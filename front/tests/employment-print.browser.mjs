import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,channel:'chrome'});
const schema=await (await fetch('https://futsi.onrender.com/api/public-employment-form/')).json();
const fields=Object.fromEntries(schema.sections.flatMap(s=>s.fields||s.groups.flatMap(g=>g.fields)).map((f,i)=>[f.key,`Respuesta ficticia ${i+1}`]));
fields.empleo_1_separacion='Respuesta extensa de ejemplo. '.repeat(65)+'FIN DE RESPUESTA';
fields.empleo_2_compania='Información extensa adicional. '.repeat(60)+'FIN SEGUNDA RESPUESTA';
fields.software='<img src=x onerror=alert(1)> Excel';
const row={id:10,name:'Persona ficticia',position:'Auxiliar',email:'a@example.invalid',phone:'5500000000',submitted_at:'2026-11-10T18:00:00Z',receipt:'folio-ficticio',link_status:'pending',fields,candidates:[],seen:false};
try{for(const width of [320,390,1440]){
 const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),queries=[];row.seen=false;
 await page.addInitScript(()=>{localStorage.setItem('futsi_token','fake');const open=window.open.bind(window);window.open=(...args)=>{const child=open(...args);if(child)child.print=()=>{};return child;};});
 await page.route('**/api/**',async route=>{const u=new URL(route.request().url());let data;if(u.pathname==='/api/auth/me/')data={role:'collaborator',section_permissions:['veronica_only']};else if(u.pathname==='/api/recruitment-exams/')data={results:[]};else if(u.pathname==='/api/recruitment-applications/'){queries.push(Object.fromEntries(u.searchParams));data={public_url:'https://example.invalid',sections:schema.sections,count:1,page:1,results:[row]};}else if(u.pathname==='/api/recruitment-applications/10/'){if(route.request().method()==='POST')row.seen=route.request().postDataJSON().seen;data=row;}else throw Error(u.pathname);await route.fulfill({json:data});});
 await page.goto('http://127.0.0.1:5210/#/examenes/formatos-postulaciones');
 const menu=width<=900?page.locator('dialog.exam-nav-drawer'):page.locator('.exam-sidebar');
 const choose=async name=>{if(width<=900)await page.getByRole('button',{name:'Abrir menú de exámenes'}).click();const button=menu.getByRole('button',{name,exact:true});assert((await button.boundingBox()).height>=44);await button.click();if(width<=900)assert.equal(await menu.isVisible(),false);};
 assert.equal(await page.getByLabel('Enlace para postulantes').count(),0);
 await choose('Enviar link');assert.equal(await page.getByLabel('Enlace para postulantes').inputValue(),'https://example.invalid');assert.equal(await page.getByRole('button',{name:'Ver datos',exact:true}).count(),0);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await choose('Postulaciones recibidas');
 await page.getByLabel('Buscar en los datos del formato').fill('Per');await page.waitForFunction(()=>window.location.hash.includes('formatos-postulaciones'));
 await page.waitForTimeout(450);assert.equal(queries.at(-1).q,'Per');
 await page.getByLabel('Puesto solicitado',{exact:true}).fill('Aux');await page.waitForTimeout(450);assert.equal(queries.at(-1).position,'Aux');
 assert(await page.getByRole('columnheader',{name:'Visto'}).isVisible());
 const seen=page.getByRole('checkbox',{name:'Ya visto: Persona ficticia'});await seen.click();await page.getByText('Postulación marcada como ya vista.',{exact:false}).waitFor();assert(await seen.isChecked());
 await page.getByRole('button',{name:'Ver todos los datos: Persona ficticia'}).click();
 assert.equal(await page.getByLabel('Enlace para postulantes').count(),0);
 await choose('Enviar link');await choose('Postulaciones recibidas');assert(await page.getByRole('button',{name:'Imprimir',exact:true}).isVisible());
 const print=page.getByRole('button',{name:'Imprimir',exact:true});assert((await print.boundingBox()).height>=44);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const popupPromise=page.waitForEvent('popup');await print.click();const popup=await popupPromise;
 await popup.getByText('FIN DE RESPUESTA',{exact:false}).waitFor();
 await popup.waitForFunction(()=>{const img=document.querySelector('img.watermark');return img?.complete && img.naturalWidth>0;});
 assert.equal(await popup.locator('.field').count(),Object.keys(fields).length);assert.equal(await popup.locator('img').count(),1);assert(await popup.getByText('<img src=x onerror=alert(1)> Excel',{exact:false}).count());
 if(width===1440){const pdf=await popup.pdf({path:'C:/Users/daniel/Documents/marco/mexprod/tmp/employment-print-qa.pdf',format:'Letter',printBackground:true,preferCSSPageSize:true});const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');const document=await getDocument({data:new Uint8Array(pdf),useSystemFonts:true}).promise;let extracted='';for(let i=1;i<=document.numPages;i++)extracted+=(await (await document.getPage(i)).getTextContent()).items.map(item=>item.str||'').join(' ')+' ';assert(extracted.includes('FIN DE RESPUESTA'));assert(extracted.includes('FIN SEGUNDA RESPUESTA'));for(let i=1;i<=80;i++)if(i!==42&&i!==43&&i!==31)assert(extracted.includes(`Respuesta ficticia ${i}`));}
 await context.close();
}console.log('Impresión, texto completo y móvil: OK');}finally{await browser.close();}
