'use strict';

const $ = id => document.getElementById(id);
const letters = 'ABCDE';
const range = n => Array.from({length:n}, (_,i) => i);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[c]);
const views = {
  folhas:['Folhas de respostas','Configure o cartão-resposta, veja a prévia e imprima em A4.'],
  gabarito:['Gerador de gabarito','Selecione a resposta correta de cada questão e baixe o gabarito.'],
  formatador:['Formatador de prova','Importe questões de um documento ou cole o texto para preparar uma prova.'],
  prova:['Gerador de prova','Monte uma avaliação selecionando questões do seu banco local.'],
  corretor:['Corretor em lote','Corrija cartões do Folha Certa a partir de um PDF ou de imagens digitalizadas.']
};
const scripts = new Map();
function library(file) {
  if (!scripts.has(file)) {
    scripts.set(file, new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = file;
      script.onload = resolve;
      script.onerror = () => {
        scripts.delete(file);
        reject(new Error('Falha ao carregar a biblioteca do arquivo.'));
      };
      document.head.append(script);
    }));
  }
  return scripts.get(file);
}

function save(name, content, type='text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const a = Object.assign(document.createElement('a'), {href:url,download:name});
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function print(html) {
  $('print').innerHTML = html;
  window.print();
}

function options(n, selected) {
  return range(n).map(i => '<option '+(i+1===selected?'selected':'')+'>'+(i+1)+'</option>').join('');
}
function dimensions(n=20) {
  return '<label>Questões<select id="count">'+options(100,n)+'</select></label>'+
    '<label>Alternativas<select id="alternatives"><option>3</option><option>4</option><option selected>5</option></select></label>';
}
function config() {
  return {
    n:Number($('count').value), a:Number($('alternatives').value),
    half:$('half')?.checked && Number($('count').value)<=30,
    labels:range(4).map(i => $('label'+i)?.value.trim() || ''),
    id:$('identification')?.value || 'text'
  };
}

const fiducials = [[9,9],[201,9],[9,288],[201,288]];
function locations(n,a,half,slot=0) {
  const columns = half ? 3 : n>50 ? 4 : n>25 ? 3 : 2;
  const rows = Math.ceil(n/columns);
  const height = half ? 148.5 : 297;
  return range(n).map(q => {
    const x = 14 + Math.floor(q/rows)*(182/columns);
    const y = slot*148.5 + (half ? 77 : 108) + q%rows*Math.min(7,(height-(half?89:120))/rows);
    return {x,y, bubbles:range(a).map(i => [x+11+i*6.5,y])};
  });
}
function svgText(x,y,value,size=3.3,extra='') {
  return '<text x="'+x+'" y="'+y+'" font-size="'+size+'" '+extra+'>'+esc(value)+'</text>';
}
function sheet(c, people) {
  const svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 297" role="img" aria-label="Folha de respostas"><rect width="210" height="297" fill="white"/><g fill="#000" font-family="Arial, sans-serif">'];
  svg.push(...fiducials.map(([x,y])=>'<rect x="'+(x-2)+'" y="'+(y-2)+'" width="4" height="4"/>'));
  for (const [slot,p] of people.entries()) {
    const top = slot*148.5;
    svg.push(svgText(14,top+20,c.labels[0]||'Folha de respostas',6,'font-weight="700"'));
    c.labels.slice(1).forEach((s,i) => svg.push(svgText(14,top+27+i*5,s,3.5)));
    svg.push(svgText(14,top+46,'Nome: '+(p.name||'____________________________________________')));
    if (c.id!=='none') svg.push(svgText(14,top+53,'ID: '+(p.id||'_____________________')));
    svg.push(svgText(14,top+62,'Preencha completamente uma única bolha por questão.',3.2));
    svg.push(svgText(196,top+20,c.n+' questões','3.4','text-anchor="end"'));
    for (const [i,{x,y,bubbles}] of locations(c.n,c.a,c.half,slot).entries()) {
      svg.push(svgText(x,y+1.1,i+1,3.1,'font-weight="700"'));
      bubbles.forEach(([bx,by],j) => {
        svg.push('<circle cx="'+bx+'" cy="'+by+'" r="2.45" fill="none" stroke="#000" stroke-width=".38"/>');
        svg.push(svgText(bx,by+.92,letters[j],2.45,'text-anchor="middle" fill="#999"'));
      });
    }
  }
  if(c.half) svg.push('<path d="M8 148.5h194" stroke="#666" stroke-width=".3" stroke-dasharray="2 2"/>');
  return svg.join('')+'</g></svg>';
}

async function tableRows(file) {
  await library('xlsx.js');
  const source = /\.csv$/i.test(file.name) ? await file.text() : await file.arrayBuffer();
  const workbook = XLSX.read(source,{type:typeof source==='string'?'string':'array',raw:true});
  return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]],{header:1,raw:false,defval:''});
}
async function participants(file) {
  if (!file) return [];
  const rows = await tableRows(file);
  if (/^(id|identificaç[aã]o|matrícula)$/i.test(String(rows[0]?.[0]).trim())) rows.shift();
  const people = rows.filter(row=>row.some(Boolean)).map(row=>({
    id:String(row[0]??'').trim(),name:row.slice(1,3).join(' ').trim()
  }));
  if (!people.length || people.some(p=>!p.id||!p.name)) throw new Error('A planilha deve conter ID e nome em cada linha.');
  return people;
}
function showSheets() {
  $('view').innerHTML = '<div class="layout"><form class="panel" id="sheets"><h2>Dados da avaliação</h2><div class="fields">'+
    ['Título da prova','Instituição','Turma ou disciplina','Data ou observação'].map((l,i)=>'<label class="'+(!i?'full':'')+'">'+l+'<input id="label'+i+'" maxlength="'+(!i?48:75)+'" '+(!i?'required placeholder="Ex.: Avaliação de Ciências"':'placeholder="Opcional"')+'></label>').join('')+
    dimensions()+'<label class="check full"><input type="checkbox" id="half"> Duas folhas por página</label></div>'+
    '<div class="section stack"><h2>Participantes</h2><label>Identificação<select id="identification"><option value="text">Nome e ID</option><option value="none">Somente nome</option><option value="numeric">ID numérico</option></select></label>'+
    '<label>Importar participantes <small>(opcional)</small><input type="file" id="people" accept=".csv,.xlsx"></label>'+
    '<div class="hint">Colunas da planilha: ID, nome e sobrenome.</div><button type="button" id="sample">Baixar CSV de exemplo</button></div>'+
    '<div class="actions"><button class="primary">Imprimir ou salvar PDF</button></div><p id="sheet-status" role="status"></p></form>'+
    '<section class="panel"><div class="preview-head"><h2>Prévia da folha</h2><span class="meta" id="paper-meta"></span></div><div class="preview-box"><div class="preview-page" id="paper"></div></div></section></div>';
  let people=[];
  let loadID=0;
  function refresh() {
    $('half').disabled=Number($('count').value)>30;
    if ($('half').disabled) $('half').checked=false;
    const c=config();
    const first=people[0]||{};
    $('paper').innerHTML=sheet(c,c.half?[first,people[1]||{}]:[first]);
    $('paper-meta').textContent='A4 · '+c.n+' questões · '+c.a+' alternativas';
  }
  $('sample').onclick=()=>save('participantes.csv','ID,NOME,SOBRENOME\n1001,Ana,Silva\n1002,João,Souza\n','text/csv;charset=utf-8');
  $('sheets').oninput=refresh;
  $('people').onchange=async ()=>{
    const id=++loadID;
    const status=$('sheet-status');
    const button=$('sheets').querySelector('.primary');
    button.disabled=true;
    people=[];
    try {
      const data=await participants($('people').files[0]);
      if (id!==loadID) return;
      people=data;
      status.className='hint';
      status.textContent=people.length?people.length+' participante(s) carregado(s).':'';
    } catch(e) {
      if (id!==loadID) return;
      status.className='error';
      status.textContent=e.message;
      $('people').value='';
    } finally {
      if(id===loadID) {button.disabled=false;refresh();}
    }
  };
  $('sheets').onsubmit=e=>{
    e.preventDefault();
    const c=config();
    if(c.id==='numeric' && people.some(p=>!/^\d+$/.test(p.id))) {
      $('sheet-status').className='error';
      $('sheet-status').textContent='Use somente dígitos nos IDs da planilha.';
      return;
    }
    const list=people.length?people:c.half?[{},{}]:[{}];
    const per=c.half?2:1;
    print(range(Math.ceil(list.length/per)).map(i=>'<div class="printed">'+sheet(c,list.slice(i*per,i*per+per))+'</div>').join(''));
  };
  refresh();
}

function keyText(key,a,half) {
  return '# Folha Certa | alternativas='+a+' | folhas='+ (half?2:1)+'\n'+key.map((v,i)=>(i+1)+','+v).join('\n')+'\n';
}
function showKey() {
  $('view').innerHTML='<form id="key-form" class="panel"><h2>Configuração</h2><div class="fields">'+dimensions()+
    '<label class="check full"><input id="half" type="checkbox"> Cartões com duas folhas por página</label></div>'+
    '<div class="section"><h2>Respostas corretas</h2><div id="choices" class="scroll"></div></div>'+
    '<div class="actions"><button class="primary">Baixar gabarito TXT</button></div><p id="key-status" role="status"></p></form>';
  let selections=[];
  function draw() {
    const c=config();
    $('half').disabled=c.n>30;
    if ($('half').disabled) $('half').checked=false;
    $('choices').innerHTML=range(c.n).map(i=>'<div class="choice" role="group" aria-label="Questão '+(i+1)+'"><b>'+ (i+1)+'</b>'+
      [...letters.slice(0,c.a)].map(v=>'<label><input type="radio" name="q'+i+'" value="'+v+'" '+(selections[i]===v?'checked':'')+'> '+v+'</label>').join('')+'</div>').join('');
  }
  $('count').onchange=draw;
  $('alternatives').onchange=draw;
  $('choices').onchange=e=>{selections[Number(e.target.name.slice(1))]=e.target.value;};
  $('key-form').onsubmit=e=>{
    e.preventDefault();
    const c=config();
    const key=range(c.n).map(i=>selections[i]);
    const missing=key.findIndex(v=>!v||!letters.slice(0,c.a).includes(v));
    $('key-status').className=missing<0?'hint':'error';
    $('key-status').textContent=missing<0?'Gabarito exportado.':'Selecione a resposta da questão '+(missing+1)+'.';
    if(missing<0) save('gabarito.txt',keyText(key,c.a,c.half));
  };
  draw();
}

async function readDoc(file) {
  if (!/\.docx$/i.test(file.name)) return file.text();
  await library('mammoth.js');
  return (await mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()})).value;
}

function parseExam(source) {
  return source.trim().split(/\n?^\s*\d+[.)]\s+/m).map(block=>block.trim()).filter(Boolean).map(block=>{
    const lines=block.split(/\r?\n/);
    let answer='';
    const text=lines.filter(line=>{
      const match=line.match(/^\s*(?:resposta|gabarito)\s*:\s*([A-E])\s*$/i);
      if(match) answer=match[1].toUpperCase();
      return !match;
    }).join('\n');
    return {text,answer};
  }).filter(q=>q.text.trim());
}
function examHTML(title,items) {
  return '<h1>'+esc(title||'Avaliação')+'</h1><p>Nome: _________________________________________ &nbsp; Data: ______________</p>'+
    items.map((q,i)=>'<div class="question"><strong>Questão '+(i+1)+'</strong><p>'+esc(q.text)+'</p></div>').join('');
}
function examActions(items,title) {
  $('exam-print').disabled=!items.length;
  const highest=Math.max(2,...items.map(q=>letters.indexOf(q.answer)),...items.flatMap(q=>[...q.text.matchAll(/^\s*([A-E])[.)]/gim)].map(m=>letters.indexOf(m[1].toUpperCase()))));
  $('exam-key').disabled=!items.length||items.length>100||items.some(q=>!q.answer);
  $('exam-output').innerHTML=items.length?examHTML(title,items):'<p class="hint">A prévia aparece aqui quando houver questões.</p>';
  $('exam-print').onclick=()=>print('<div class="print-exam">'+examHTML(title,items)+'</div>');
  $('exam-key').onclick=()=>save('gabarito.txt',keyText(items.map(q=>q.answer),highest+1,false));
}
function examLayout(form) {
  $('view').innerHTML='<div class="layout"><section class="panel stack"><label>Título da prova<input id="exam-title" value="Avaliação"></label>'+form+
    '<div class="actions"><button class="primary" id="exam-print">Imprimir ou salvar PDF</button><button id="exam-key">Baixar gabarito TXT</button></div><p id="exam-status" role="status"></p></section>'+
    '<section class="panel"><h2>Prévia da prova</h2><div id="exam-output" class="scroll"></div></section></div>';
}
function showTypesetter() {
  examLayout('<label>Importar documento<input type="file" id="exam-file" accept=".docx,.txt"></label>'+
    '<label>Questões<textarea id="exam-text" rows="11" placeholder="1. Qual é a capital do Brasil?&#10;A) São Paulo&#10;B) Brasília&#10;C) Salvador&#10;Resposta: B"></textarea></label>'+
    '<p class="hint">Comece cada questão com um número seguido de ponto. Inclua uma linha “Resposta: A” em cada questão para exportar o gabarito.</p>');
  const area=$('exam-text');
  const status=$('exam-status');
  const file=$('exam-file');
  const refresh=()=>examActions(parseExam(area.value),$('exam-title').value);
  $('exam-title').oninput=area.oninput=refresh;
  file.onchange=async()=>{
    if(!file.files[0]) return;
    file.disabled=true;
    try {
      area.value=await readDoc(file.files[0]);
      status.textContent='';
      if(area.isConnected) refresh();
    } catch(e) {status.className='error';status.textContent=e.message;}
    finally {file.disabled=false;file.value='';}
  };
  refresh();
}
function showBuilder() {
  examLayout('<h2>Banco de questões</h2><label>Adicionar questões<textarea id="bank-input" rows="6" placeholder="1. Enunciado&#10;A) Alternativa&#10;B) Alternativa&#10;C) Alternativa&#10;Resposta: A"></textarea></label>'+
    '<div class="row"><button id="bank-add">Adicionar ao banco</button><label>Importar DOCX ou TXT<input type="file" id="bank-file" accept=".docx,.txt"></label></div><div id="bank-list" class="scroll"></div>');
  let bank;
  try {bank=JSON.parse(localStorage.getItem('folha-certa-bank'))||[];} catch {bank=[];}
  const selected=new Set();
  const status=$('exam-status');
  const list=$('bank-list');
  function refresh() {
    list.innerHTML=bank.length?bank.map((q,i)=>'<div class="question row"><label class="check"><input type="checkbox" data-select="'+i+'" '+(selected.has(i)?'checked':'')+'> '+esc(q.text.split('\n')[0])+'</label><button data-remove="'+i+'" aria-label="Excluir questão '+(i+1)+'">Excluir</button></div>').join(''):'<p class="hint">Adicione questões para montar sua prova.</p>';
    examActions(bank.filter((_,i)=>selected.has(i)),$('exam-title').value);
  }
  function persist() {
    try {localStorage.setItem('folha-certa-bank',JSON.stringify(bank));}
    catch {status.textContent='O navegador não conseguiu salvar o banco de questões.';}
  }
  function add(source) {
    const items=parseExam(source);
    status.textContent='';
    if(!items.length) {status.textContent='Insira pelo menos uma questão.';return;}
    const start=bank.length;
    bank.push(...items);
    items.forEach((_,i)=>selected.add(start+i));
    persist();
    refresh();
  }
  $('bank-add').onclick=()=>{const area=$('bank-input');add(area.value);area.value='';};
  $('bank-file').onchange=async e=>{
    const file=e.target;
    if(!file.files[0]) return;
    file.disabled=true;
    try {const source=await readDoc(file.files[0]);if(file.isConnected) add(source);}
    catch(err){status.textContent=err.message;}
    finally {file.disabled=false;file.value='';}
  };
  list.onchange=e=>{
    const i=Number(e.target.dataset.select);
    if(e.target.checked) selected.add(i); else selected.delete(i);
    examActions(bank.filter((_,j)=>selected.has(j)),$('exam-title').value);
  };
  list.onclick=e=>{
    if(e.target.dataset.remove===undefined) return;
    const i=Number(e.target.dataset.remove);
    const rest=[...selected].filter(j=>j!==i).map(j=>j>i?j-1:j);
    selected.clear();
    rest.forEach(j=>selected.add(j));
    bank.splice(i,1);
    persist();
    refresh();
  };
  $('exam-title').oninput=()=>examActions(bank.filter((_,i)=>selected.has(i)),$('exam-title').value);
  refresh();
}

function parseKey(source) {
  const meta=source.match(/^# Folha Certa \| alternativas=([3-5]) \| folhas=([12])/m);
  const text=source.split(/\r?\n/).filter(l=>!l.trim().startsWith('#')).join('\n').trim().toUpperCase();
  const lines=text.split(/\r?\n/).filter(l=>l.trim());
  const numbered=lines.map(line=>line.trim().match(/^(\d+)\s*[,.:;\-\s]\s*([A-E])$/));
  const key=numbered.every((match,i)=>match&&Number(match[1])===i+1)
    ? numbered.map(m=>m[2]) : text.split(/[\s,;]+/);
  if(!key.length||key.length>100||key.some(v=>!(/^[A-E]$/).test(v))) {
    throw new Error('Use uma sequência de A a E ou linhas como 1,A e 2,B.');
  }
  return {key,a:meta?Number(meta[1]):null,half:meta?meta[2]==='2':null};
}

function readMarkers(image) {
  const {width:w,height:h,data}=image;
  const dark=(x,y)=>{
    const i=4*(Math.round(y)*w+Math.round(x));
    return data[i]+data[i+1]+data[i+2]<330;
  };
  const points=fiducials.map(([mx,my])=>{
    const cx=w*mx/210,cy=h*my/297;
    const radius=Math.max(2,Math.round(w*.005));
    const step=Math.max(1,Math.floor(radius/2));
    let best=null,bestRank=Infinity;
    for(let y=Math.max(radius,Math.round(cy-h*.055));y<Math.min(h-radius,cy+h*.055);y+=step) {
      for(let x=Math.max(radius,Math.round(cx-w*.055));x<Math.min(w-radius,cx+w*.055);x+=step) {
        if(![-radius,0,radius].every(dy=>[-radius,0,radius].every(dx=>dark(x+dx,y+dy)))) continue;
        const x0=x-Math.round(w*.014),x1=x+Math.round(w*.014);
        const y0=y-Math.round(h*.010),y1=y+Math.round(h*.010);
        let sx=0,sy=0,n=0;
        for(let v=Math.max(y0,0);v<=Math.min(y1,h-1);v++) {
          for(let u=Math.max(x0,0);u<=Math.min(x1,w-1);u++) if(dark(u,v)) {sx+=u;sy+=v;n++;}
        }
        const expected=w*h*16/(210*297);
        if(n<expected*.45||n>expected*1.45) continue;
        const rank=Math.abs(n/expected-1)+Math.hypot((sx/n-x)/w,(sy/n-y)/h)*20;
        if(rank<bestRank){bestRank=rank;best=[sx/n,sy/n];}
      }
    }
    return best;
  });
  if(points.some(p=>!p)) throw new Error('marcas de alinhamento não encontradas. Digitalize a página A4 inteira, com as quatro marcas visíveis.');
  return points;
}

function scanPage(canvas,c) {
  const image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
  const p=readMarkers(image);
  function fill(bx,by) {
    let count=0,total=0;
    for(let dy=-1.5;dy<=1.5;dy+=.3) for(let dx=-1.5;dx<=1.5;dx+=.3) {
      if(Math.hypot(dx,dy)>1.55) continue;
      const u=(bx+dx-9)/192,v=(by+dy-9)/279;
      const x=Math.round((1-v)*((1-u)*p[0][0]+u*p[1][0])+v*((1-u)*p[2][0]+u*p[3][0]));
      const y=Math.round((1-v)*((1-u)*p[0][1]+u*p[1][1])+v*((1-u)*p[2][1]+u*p[3][1]));
      const i=4*(y*image.width+x);
      if(image.data[i]+image.data[i+1]+image.data[i+2]<380) count++;
      total++;
    }
    return count/total;
  }
  return range(c.half?2:1).map(slot=>locations(c.n,c.a,c.half,slot).map(({bubbles})=>{
    const ranked=bubbles.map(([x,y],i)=>[fill(x,y),letters[i]]).sort((a,b)=>b[0]-a[0]);
    if(ranked[0][0]<.20) return '';
    if(ranked[0][0]<.42||ranked[1][0]>.30||ranked[0][0]-ranked[1][0]<.22) return '?';
    return ranked[0][1];
  }));
}

async function* pages(file) {
  if (/\.pdf$/i.test(file.name)) {
    await library('pdf.js');
    pdfjsLib.GlobalWorkerOptions.workerSrc='pdf.worker.js';
    const task=pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false});
    try {
      const pdf=await task.promise;
      for(let i=1;i<=pdf.numPages;i++){
        const page=await pdf.getPage(i);
        const base=page.getViewport({scale:1});
        const viewport=page.getViewport({scale:1200/base.width});
        const canvas=document.createElement('canvas');
        canvas.width=Math.ceil(viewport.width);
        canvas.height=Math.ceil(viewport.height);
        await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
        yield canvas;
      }
    } finally {await task.destroy();}
  } else {
    const bitmap=await createImageBitmap(file);
    try {
      const canvas=document.createElement('canvas');
      canvas.width=1200;
      canvas.height=Math.round(1200*bitmap.height/bitmap.width);
      canvas.getContext('2d',{alpha:false}).drawImage(bitmap,0,0,canvas.width,canvas.height);
      yield canvas;
    } finally {bitmap.close();}
  }
}

function csvCell(value) {
  const text=String(value??'');
  return '"'+(/^[=+@\-\t\r]/.test(text)?"'"+text:text).replaceAll('"','""')+'"';
}
function showGrader() {
  $('view').innerHTML='<div class="layout"><form class="panel stack" id="grade-form"><h2>Arquivos da correção</h2>'+
    '<label>Cartões digitalizados<input id="scans" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" multiple required></label>'+
    '<label>Gabarito<input id="key-file" type="file" accept=".txt,.docx" required></label>'+
    '<label>Participantes em ordem de digitalização <small>(opcional)</small><input id="roster" type="file" accept=".xlsx,.csv"></label>'+
    '<div class="fields"><label>Alternativas<select id="grade-a"><option>3</option><option>4</option><option selected>5</option></select></label>'+
    '<label>Folhas por página<select id="grade-half"><option>1</option><option>2</option></select></label></div>'+
    '<p class="hint">Digitalize a página A4 inteira, na vertical, com as quatro marcas pretas. Para duas folhas por página, digitalize antes de cortar ou recomponha a página.</p>'+
    '<div class="actions"><button id="grade-start" class="primary">Corrigir arquivos</button></div><p id="grade-status" role="status"></p></form>'+
    '<section class="panel"><h2>Resultados da correção</h2><div id="grade-results"><p class="hint">Adicione os cartões e o gabarito para começar.</p></div></section></div>';
  const form=$('grade-form');
  const status=$('grade-status');
  const result=$('grade-results');
  const button=$('grade-start');
  form.onsubmit=async e=>{
    e.preventDefault();
    const files=[...$('scans').files];
    const keyFile=$('key-file').files[0],roster=$('roster').files[0];
    const a=Number($('grade-a').value),half=$('grade-half').value==='2';
    button.disabled=true;
    status.className='hint';
    status.textContent='Lendo arquivos…';
    result.innerHTML='';
    try {
      const parsed=parseKey(await readDoc(keyFile));
      const key=parsed.key;
      const c={a:parsed.a??a,half:parsed.half??half,n:key.length};
      if((c.half&&c.n>30)||key.some(v=>!letters.slice(0,c.a).includes(v))) throw new Error('Confira o número de alternativas e o formato de página no gabarito.');
      const people=await participants(roster);
      const results=[],errors=[];
      let index=0;
      for(const file of files) {
        let page=0;
        try {
          for await(const canvas of pages(file)){
            if(!form.isConnected) return;
            const label=file.name+' · página '+(++page);
            status.textContent='Processando '+label+'…';
            let detected;
            try {detected=scanPage(canvas,c);}
            catch(err) {errors.push(label+': '+err.message);index+=c.half?2:1;continue;}
            detected.forEach((answers,j)=>{
              const person=people[index++];
              if(c.half&&j===1&&people.length&&index>people.length&&!answers.some(Boolean)) return;
              results.push({label:label+(c.half?' · cartão '+(j+1):''),person,answers});
            });
          }
        } catch(err) {errors.push(file.name+': '+err.message);}
      }
      if(!form.isConnected) return;
      status.textContent=results.length+' cartão(ões) processado(s).';
      renderResults(result,results,key,c.a,errors);
    } catch(err) {status.className='error';status.textContent=err.message;}
    finally {button.disabled=false;}
  };
}
function renderResults(target,results,key,a,errors) {
  const score=row=>row.answers.filter((v,i)=>v===key[i]).length;
  const flagged=row=>row.answers.filter(v=>v==='?').length;
  function update(i) {
    const row=results[i];
    target.querySelector('[data-summary="'+i+'"]').textContent=
      (row.person?.name||'Cartão '+(i+1))+' · '+score(row)+'/'+key.length+' acertos · '+flagged(row)+' para revisar';
    const active=results.filter(item=>!item.excluded);
    const average=active.length?active.reduce((sum,item)=>sum+score(item),0)/active.length:0;
    target.querySelector('[data-average]').textContent=active.length+' cartão(ões) no relatório · média '+average.toLocaleString('pt-BR',{maximumFractionDigits:2})+'/'+key.length;
    target.querySelector('[data-export]').disabled=!active.length;
    target.querySelector('[data-report]').disabled=!active.length;
  }
  target.innerHTML=errors.map(message=>'<p class="error">'+esc(message)+'</p>').join('')+
    (results.length?'<p class="meta" data-average></p><div class="stack">'+results.map((row,i)=>'<details><summary data-summary="'+i+'"></summary><p class="hint">'+esc(row.label)+'</p><label class="check"><input type="checkbox" data-exclude="'+i+'"> Excluir do relatório</label>'+
      '<div class="fields scroll">'+row.answers.map((answer,j)=>'<label>Questão '+(j+1)+' · gabarito '+key[j]+'<select data-row="'+i+'" data-answer="'+j+'">'+
      ['', '?',...letters.slice(0,a)].map(v=>'<option value="'+v+'" '+(v===answer?'selected':'')+'>'+(v==='?'?'Revisar':v||'Em branco')+'</option>').join('')+'</select></label>').join('')+'</div></details>').join('')+
      '</div><div class="actions"><button data-export class="primary">Baixar resultados CSV</button><button data-report>Imprimir relatório</button></div>':'<p>Nenhum cartão pôde ser corrigido.</p>');
  if(!results.length) return;
  results.forEach((_,i)=>update(i));
  target.onchange=e=>{
    if(e.target.dataset.exclude!==undefined){
      const i=Number(e.target.dataset.exclude);
      results[i].excluded=e.target.checked;
      update(i);
    }
    if(e.target.dataset.answer!==undefined){
      const i=Number(e.target.dataset.row);
      results[i].answers[Number(e.target.dataset.answer)]=e.target.value;
      update(i);
    }
  };
  target.querySelector('[data-export]').onclick=()=>{
    const rows=[['Arquivo','ID','Nome','Acertos','Total','Revisar',...key.map((_,i)=>'Q'+(i+1))],
      ...results.filter(row=>!row.excluded).map(row=>[row.label,row.person?.id,row.person?.name,score(row),key.length,flagged(row),...row.answers])];
    save('resultados.csv','\uFEFF'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n'),'text/csv;charset=utf-8');
  };
  target.querySelector('[data-report]').onclick=()=>{
    const active=results.filter(row=>!row.excluded);
    print('<div class="print-exam"><h1>Relatório de correção</h1><p>'+esc(target.querySelector('[data-average]').textContent)+'</p>'+
      active.map((row,i)=>'<div class="question"><strong>'+esc(row.person?.name||'Cartão '+(i+1))+'</strong><p>'+
      esc(row.label)+' · '+score(row)+'/'+key.length+' · '+flagged(row)+' para revisar</p><p>'+
      row.answers.map((v,j)=>(j+1)+': '+(v||'–')+(v===key[j]?' ✓':'')).join(' · ')+'</p></div>').join('')+'</div>');
  };
}

function route(){
  const requested=location.hash.slice(1);
  const page=Object.hasOwn(views,requested)?requested:'folhas';
  const [title,description]=views[page];
  $('title').textContent=title;
  $('description').textContent=description;
  $('crumb').textContent=(page==='corretor'?'Avaliações':'Ferramentas')+' / '+title;
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.hash==='#'+page) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  ({folhas:showSheets,gabarito:showKey,formatador:showTypesetter,prova:showBuilder,corretor:showGrader})[page]();
}
addEventListener('hashchange',route);
route();
