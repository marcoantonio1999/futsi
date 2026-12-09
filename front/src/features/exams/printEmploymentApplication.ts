type Field = {key:string;label:string};
type FieldGroup = {title:string;fields:Field[]};
type Section = {title:string;fields?:Field[];groups?:FieldGroup[]};
type Application = {name:string;submitted_at:string;receipt:string;fields?:Record<string,string>};

const jobFieldKey = (field: Field) => field.key.match(/^empleo_\d+_(.+)$/)?.[1] ?? '';

function employmentHistory(doc: Document, jobs: FieldGroup[], values: Record<string,string>) {
  const table = doc.createElement('table');
  table.className = 'fields employment-history';
  const headings = table.createTHead().insertRow();
  for (const label of ['Información', ...jobs.map(job => job.title)]) {
    const heading = doc.createElement('th');
    heading.scope = 'col';
    heading.textContent = label;
    headings.appendChild(heading);
  }

  const fieldsByJob = jobs.map(job => new Map(job.fields.map(field => [jobFieldKey(field), field])));
  const rows = new Map(jobs.flatMap(job => job.fields.map(field => [jobFieldKey(field), field.label] as const)));
  const body = table.createTBody();
  for (const [key, label] of rows) {
    const row = body.insertRow();
    const title = doc.createElement('th');
    title.scope = 'row';
    title.textContent = label;
    row.appendChild(title);
    for (const fields of fieldsByJob) {
      const field = fields.get(key);
      const cell = row.insertCell();
      const value = field ? values[field.key] : '';
      cell.textContent = value?.trim() ? value : '—';
      cell.className = value?.trim() ? 'field' : 'field empty';
      if (value?.length > 500) row.className = 'long-row';
    }
  }
  return table;
}

// Build the document with DOM nodes so applicant text is never interpreted as HTML.
export function printEmploymentApplication(application:Application,sections:Section[],logo:string) {
  const view=window.open('','_blank');
  if(!view) throw new Error('Permite las ventanas emergentes para imprimir la solicitud.');
  const doc=view.document;
  doc.title='Solicitud de empleo';
  const style=doc.createElement('style');
  style.textContent=`@page{size:letter;margin:10mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#17281e;margin:0;font-size:9pt;line-height:1.22}.watermark{position:fixed;top:30%;left:20%;width:60%;height:auto;opacity:.13;filter:grayscale(1) invert(1);z-index:-1}header{border:1px solid #436b50;margin-bottom:9px}header .title-band{background:#07592b;color:#fff;padding:7px 10px}h1{font-size:16pt;margin:0}header p{margin:0;padding:6px 10px;font-size:8pt;overflow-wrap:anywhere}h2{font-size:10pt;letter-spacing:.03em;text-transform:uppercase;background:#07592b;color:#fff;border:1px solid #07592b;padding:5px 8px;margin:9px 0 0;break-after:avoid}h3{font-size:9pt;background:#e4eee5;color:#173d25;border:1px solid #8aa68e;border-bottom:0;padding:4px 7px;margin:0;break-after:avoid}.fields{width:100%;border-collapse:collapse;table-layout:fixed}.fields tr{break-inside:avoid;page-break-inside:avoid}.fields td{width:50%;border:1px solid #9bb3a0;vertical-align:top;padding:4px 6px;overflow-wrap:anywhere;white-space:pre-wrap}.label{display:block;font-size:7pt;font-weight:bold;color:#496451;margin-bottom:2px}.value{display:block;white-space:pre-wrap}.empty{color:#7b8b7e}footer{border-top:1px solid #a9c5af;margin-top:9px;padding-top:5px;color:#315640;font-size:8pt}@media print{*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;
  style.textContent+=`
    .fields tr.long-row { break-inside: auto; page-break-inside: auto; }
    .employment-history { font-size: 8.5pt; }
    .employment-history thead { display: table-header-group; }
    .employment-history th { text-align: left; background: #e4eee5; color: #173d25; font-size: 8pt; }
    .employment-history th:first-child { width: 21%; }
    .employment-history th, .employment-history td {
      border: 1px solid #9bb3a0;
      padding: 4px 5px;
      vertical-align: top;
      overflow-wrap: anywhere;
    }
    .employment-history td { width: auto; }
  `;
  doc.head.appendChild(style);
  const header=doc.createElement('header'),img=doc.createElement('img'),heading=doc.createElement('div');
  img.src=new URL(logo,window.location.href).href; img.alt=''; img.className='watermark';doc.body.appendChild(img);
  heading.className='title-band';const title=doc.createElement('h1');title.textContent='Solicitud de empleo';heading.appendChild(title);
  const meta=doc.createElement('p');meta.textContent=`${application.name} · ${new Date(application.submitted_at).toLocaleString('es-MX',{timeZone:'America/Mexico_City'})} · Folio: ${application.receipt}`;
  header.append(heading,meta);doc.body.appendChild(header);
  const addFields=(fields:Field[])=>{
    const table=doc.createElement('table');table.className='fields';const body=doc.createElement('tbody');
    for(let i=0;i<fields.length;i+=2){const row=doc.createElement('tr');
      const pair=fields.slice(i,i+2);if(pair.some(field=>(application.fields?.[field.key]?.length||0)>500))row.className='long-row';
      for(const field of pair){const item=doc.createElement('td'),label=doc.createElement('span'),value=doc.createElement('span');if(pair.length===1)item.colSpan=2;item.className='field';label.className='label';label.textContent=field.label;const text=application.fields?.[field.key];value.className=text?.trim()?'value':'value empty';value.textContent=text?.trim()?text:'—';item.append(label,value);row.appendChild(item);}
      body.appendChild(row);
    }table.appendChild(body);doc.body.appendChild(table);
  };
  for (const section of sections) {
    const heading = doc.createElement('h2');
    heading.textContent = section.title;
    doc.body.appendChild(heading);
    if (section.fields) addFields(section.fields);
    const groups = section.groups ?? [];
    const jobs = groups.filter(group => group.fields.length && group.fields.every(jobFieldKey));
    if (jobs.length) doc.body.appendChild(employmentHistory(doc, jobs, application.fields ?? {}));
    for (const group of groups) {
      if (jobs.includes(group)) continue;
      const subheading = doc.createElement('h3');
      subheading.textContent = group.title;
      doc.body.appendChild(subheading);
      addFields(group.fields);
    }
  }
  const footer=doc.createElement('footer');footer.textContent='BPOWER ACADEMY · Solicitud de empleo';doc.body.appendChild(footer);
  const ready=img.decode?img.decode().catch(()=>undefined):Promise.resolve();
  void ready.then(()=>{view.focus();view.print();});
}
