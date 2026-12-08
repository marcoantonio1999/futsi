from datetime import datetime, timezone

from face_station.app.store import LocalStore


def reporting_store(tmp_path):
    store = LocalStore(tmp_path)
    store.replace_bootstrap([
        {'key':'student:1','type':'student','id':1,'name':'Alumno Vinculado','reference_version':''},
        {'key':'student:2','type':'student','id':2,'name':'Otro Alumno','reference_version':''},
    ], [], [{'person_key':'student:1','month':'2026-11','payment_count':1,'amount':'1000.00','last_paid_at':'2026-11-02'}])
    with store.connection() as db:
        for key in ['alias-a', 'alias-b', 'sin-vinculo']:
            db.execute('''INSERT INTO unknown_subjects
                (subject_id,temporary_name,status,centroid,first_seen_at,last_seen_at,updated_at)
                VALUES (?,?,'consolidated',?,'2026-11-02','2026-11-03','2026-11-03')''',
                (key, key, b''))
        db.execute("UPDATE unknown_subjects SET status='linked',linked_person_key='student:1' WHERE subject_id IN ('alias-a','alias-b')")
    for key, kind, day in [('student:1','known',2),('alias-a','unknown',2),('alias-b','unknown',2),('alias-a','unknown',3),('student:1','known',4)]:
        store.upsert_presence(key,kind,datetime(2026,11,day,18,tzinfo=timezone.utc),0)
    return store


def test_linked_aliases_count_once_per_student_day_and_session(tmp_path):
    store = reporting_store(tmp_path)
    result = store.monthly_attendance('2026-11',kind='known')
    assert result['total'] == 1
    row = result['items'][0]
    assert row['subject_key'] == 'student:1'
    assert row['subject_kind'] == 'known'
    assert row['name'] == 'Alumno Vinculado'
    assert row['attendance_days'] == 3
    assert row['session_count'] == 3
    assert row['detection_count'] == 5
    assert result['summary']['expected_payers'] == 1
    assert result['summary']['payment_registered'] == 1
    assert result['summary']['payment_missing'] == 0
    assert row['payment_amount'] == 1000
    assert store.monthly_attendance('2026-11',kind='unknown')['total'] == 0
    assert store.monthly_attendance('2026-11',query='Alumno Vinculado')['total'] == 1
    assert store.monthly_attendance('2026-10',kind='known')['total'] == 0


def test_link_changes_reflect_in_reporting_without_rewriting_history(tmp_path):
    store = reporting_store(tmp_path)
    with store.connection() as db:
        original = [tuple(row) for row in db.execute('SELECT * FROM daily_presence ORDER BY subject_key,presence_date')]
        db.execute("UPDATE unknown_subjects SET status='consolidated',linked_person_key=NULL WHERE subject_id='alias-a'")
    assert store.monthly_attendance('2026-11',kind='unknown')['total'] == 1
    with store.connection() as db:
        db.execute("UPDATE unknown_subjects SET status='linked',linked_person_key='student:2' WHERE subject_id='alias-a'")
    result = store.monthly_attendance('2026-11',kind='known')
    assert result['total'] == 2
    assert {r['subject_key']:r['attendance_days'] for r in result['items']} == {'student:1':2,'student:2':2}
    assert store.monthly_attendance('2026-11',kind='unknown')['total'] == 0
    with store.connection() as db:
        assert original == [tuple(row) for row in db.execute('SELECT * FROM daily_presence ORDER BY subject_key,presence_date')]


def test_inactive_unknown_states_and_missing_targets_are_not_converted(tmp_path):
    store = reporting_store(tmp_path)
    with store.connection() as db:
        db.execute("UPDATE unknown_subjects SET status='ignored' WHERE subject_id='alias-a'")
        db.execute("UPDATE unknown_subjects SET linked_person_key='student:missing' WHERE subject_id='alias-b'")
    result = store.monthly_attendance('2026-11')
    assert result['summary']['known'] == 1
    assert result['summary']['unknown'] == 1
    known = store.monthly_attendance('2026-11',kind='known')['items'][0]
    assert known['attendance_days'] == 2
    assert store.monthly_attendance('2026-11',kind='unknown')['items'][0]['subject_key'] == 'alias-b'


def test_known_detail_includes_linked_dates_photos_and_cursor(tmp_path):
    store = reporting_store(tmp_path)
    ids = []
    with store.connection() as db:
        for key,kind,day in [('alias-a','unknown',2),('alias-a','unknown',3),('student:1','known',4)]:
            path = store.faces_dir / f'{key.replace(":","_")}-{day}.jpg'
            path.write_bytes(b'local evidence fixture')
            cursor = db.execute('''INSERT INTO face_crops
                (subject_key,subject_kind,seen_at,crop_path,quality_pass,evidence_selected,created_at)
                VALUES (?,?,?,?,1,1,?)''',(key,kind,f'2026-11-{day:02d}T12:00:00-06:00',str(path),'2026-11-04'))
            ids.append(cursor.lastrowid)
    result = store.detection_detail('known','student:1',selected_month='2026-11',limit=1)
    assert result['summary']['attendance_days'] == 3
    assert result['summary']['sessions'] == 3
    assert result['summary']['detections'] == 5
    assert result['total_crops'] == 3
    assert result['next_cursor']
    second = store.detection_detail('known','student:1',selected_month='2026-11',limit=1,cursor=result['next_cursor'])
    assert result['crops'][0]['id'] != second['crops'][0]['id']
    photos = store.detection_detail('known','student:1',selected_month='2026-11',attendance_only=True)
    assert photos['summary']['attendance_days'] == 3
    assert len(photos['crops']) == 3
    assert {r['id'] for r in photos['crops']} == set(ids)
