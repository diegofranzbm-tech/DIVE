'use strict';

function reportScan(source,split,slot) {
  const height=split?Math.round(source.height/2):source.height;
  const image=document.createElement('canvas');
  image.width=Math.min(700,source.width);
  image.height=Math.round(height*image.width/source.width);
  image.getContext('2d').drawImage(source,0,split?slot*height:0,source.width,height,0,0,image.width,image.height);
  return {url:image.toDataURL('image/jpeg',.85),width:image.width,height:image.height};
}

async function exportGradeResult(format,rows,key,labels,a) {
  const date=new Date().toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
  const percent=points=>100*points/key.length;
  if(format==='xlsx') {
    await library('xlsx.js');
    const book=XLSX.utils.book_new();
    function append(title,data,widths) {
      const sheet=XLSX.utils.aoa_to_sheet(data);
      sheet['!cols']=widths.map(wch=>({wch}));
      XLSX.utils.book_append_sheet(book,sheet,title);
    }
    const headers=['Folha','ID','Nome'];
    const totals=['Pontos','Porcentagem de Pontos'];
    const identity=row=>[row.number,row.person?.id||'',row.person?.name||''];
    const grade=row=>[row.points,Number(percent(row.points).toFixed(1))];
    const correct=key.map((answer,i)=>rows.filter(row=>row.answers[i]===answer).length);
    append('Info',[['Relatório de correção — Folha certa - CEBM'],[],...labels.map(label=>[label]),[],[date]],[66]);
    append('Lista de Pontos',[[...headers,...totals],...rows.map(row=>[...identity(row),...grade(row)])],[8,18,48,10,24]);
    append('Respostas Completas',[
      [...headers,...key.map((_,i)=>'Q'+(i+1)),...totals],
      ['Gabarito','','',...key,key.length,100],
      ...rows.map(row=>[...identity(row),...row.answers,...grade(row)]),
      ['Total de pontos por questão','','',...correct],
      ['Porcentagem de pontos por questão','','',...correct.map(n=>100*n/rows.length)]
    ],[12,18,48,...key.map(()=>6),10,24]);
    XLSX.writeFile(book,'resultado.xlsx');
    return;
  }

  await library('vendor/exam/jspdf.js');
  const logo=new Image();
  logo.src=defaultLogo;
  await logo.decode();
  const doc=new window.jspdf.jsPDF({format:'a4',unit:'mm',compress:true});
  function text(value,x,y,{size=10,bold=false,align='left',maxWidth,fitWidth}={}) {
    doc.setFont('helvetica',bold?'bold':'normal');
    doc.setFontSize(size);
    const content=String(value??'');
    if(fitWidth) {
      const width=doc.getTextWidth(content);
      if(width>fitWidth) doc.setFontSize(size*fitWidth/width);
    }
    doc.setTextColor(20);
    doc.text(content,x,y,{align,maxWidth});
  }
  function header(center=false) {
    doc.addImage(logo,'WEBP',17,14,15,15,'cebm');
    let y=35;
    labels.filter(Boolean).forEach((label,i)=>{
      text(label,center?105:17,y,{size:i?11:15,bold:i===0,align:center?'center':'left',fitWidth:176});
      y+=i?5:7;
    });
  }
  if(format==='list') {
    const ordered=[...rows].sort((left,right)=>(left.person?.name||'').localeCompare(right.person?.name||'','pt-BR')||left.number-right.number);
    const earned=rows.reduce((sum,row)=>sum+row.points,0);
    const mean=earned/rows.length;
    const deviation=Math.sqrt(rows.reduce((sum,row)=>sum+(row.points-mean)**2,0)/rows.length);
    const display=n=>n.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:2});
    const summary=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:2})+' ('+display(percent(n))+'%)';
    const bounds=[17,48,141,160,193];
    function tableRow(values,y,heading=false) {
      doc.setDrawColor(185);
      values.forEach((value,i)=>{
        const x=bounds[i], width=bounds[i+1]-x;
        doc.setFillColor(heading?225:255);
        doc.rect(x,y,width,6,'FD');
        text(value,i<2?x+2:x+width/2,y+4,{size:8,bold:heading,align:i<2?'left':'center',fitWidth:width-4});
      });
    }
    let y=62;
    header(true);
    const tableHead=()=>tableRow(['ID','Nome','Pontos','Porcentagem de Pontos'],y,true);
    tableHead();
    y+=6;
    for(const row of ordered) {
      if(y>263) {
        doc.addPage();
        header(true);
        y=62;
        tableHead();
        y+=6;
      }
      const name=row.person?.name||'Folha '+row.number;
      tableRow([row.person?.id||'',name,row.points,percent(row.points).toFixed(1).replace('.',',')+'%'],y);
      y+=6;
    }
    const distribution=rows.map(row=>row.points).sort((a,b)=>a-b);
    y+=7;
    if(y+123>273) {
      doc.addPage();
      header(true);
      y=62;
    }
    doc.setFillColor(237,245,241);
    doc.setDrawColor(174,196,185);
    doc.roundedRect(17,y,176,38,2,2,'FD');
    text('Resumo das notas obtidas',22,y+7,{size:12,bold:true});
    const stats=[
      ['Participantes avaliados',rows.length],
      ['Média da turma',summary(mean)],
      ['Pontos possíveis por prova',key.length],
      ['Maior pontuação',summary(distribution.at(-1))],
      ['Pontos obtidos pela turma',earned+' / '+(rows.length*key.length)],
      ['Menor pontuação',summary(distribution[0])],
      ['Aproveitamento da turma',display(percent(mean))+'%'],
      ['Desvio padrão',summary(deviation)]
    ];
    stats.forEach(([label,value],i)=>{
      const x=i%2?110:22;
      const rowY=y+14+Math.floor(i/2)*6;
      text(label,x,rowY,{size:8,bold:true});
      text(value,x+77,rowY,{size:8,align:'right'});
    });

    text('Distribuição das notas',105,y+48,{size:11,bold:true,align:'center'});
    const left=36,top=y+55,width=138,height=58;
    for(let i=0;i<=4;i++) {
      const tickY=top+height*i/4;
      doc.setDrawColor(220);
      doc.line(left,tickY,left+width,tickY);
      text(key.length*(1-i/4),left-3,tickY+1,{size:8,align:'right'});
    }
    doc.setDrawColor(120);
    doc.rect(left,top,width,height);
    const band=width/rows.length;
    doc.setFillColor(107,168,138);
    distribution.forEach((points,i)=>{
      const bar=height*points/key.length;
      if(bar) doc.rect(left+i*band,top+height-bar,band*.86,bar,'F');
    });
    doc.setDrawColor(165,54,52);
    doc.setLineDashPattern([1.5,1],0);
    const meanY=top+height*(1-mean/key.length);
    doc.line(left,meanY,left+width,meanY);
    doc.setLineDashPattern([],0);
    text('Participantes, da menor à maior nota',105,top+height+6,{size:8,align:'center'});
    for(let i=1;i<=doc.getNumberOfPages();i++) {
      doc.setPage(i);
      text(date,17,282,{size:8});
      text('Página '+i+' de '+doc.getNumberOfPages(),193,282,{size:8,align:'right'});
    }
    doc.save('lista.pdf');
    return;
  }

  header();
  text('Gabarito',17,62,{size:13,bold:true});
  const lineHeight=4.2;
  const columnRows=40;
  key.forEach((answer,i)=>{
    text((i+1)+'. '+answer,20+Math.floor(i/columnRows)*28,72+(i%columnRows)*lineHeight,{size:9});
  });
  for(const row of rows) {
    doc.addPage();
    header();
    const info=[
      ['Folha',row.number],['ID',row.person?.id||'—'],['Nome',row.person?.name||'—'],
      ['Total de pontos',row.points+' / '+key.length],['Porcentagem de pontos',percent(row.points).toFixed(1).replace('.',',')+'%']
    ];
    let y=66;
    info.forEach(([label,value])=>{
      text(label+': '+value,17,y,{size:9,maxWidth:83});
      y+=5+3.5*(doc.splitTextToSize(label+': '+value,83).length-1);
    });
    text('Respostas (+ indica acerto)',17,y+2,{size:9,bold:true});
    row.answers.forEach((answer,i)=>{
      const label=(i+1)+'. '+(answer||'—')+(answer===key[i]?' +':'');
      text(label,17+Math.floor(i/columnRows)*25,y+9+(i%columnRows)*3.9,{size:8});
    });
    const scanWidth=Math.min(69,108*row.scan.width/row.scan.height);
    const scanHeight=scanWidth*row.scan.height/row.scan.width;
    doc.addImage(row.scan.url,'JPEG',192-scanWidth,62,scanWidth,scanHeight);
    doc.setDrawColor(140);
    doc.rect(192-scanWidth,62,scanWidth,scanHeight);
    text('Marcações revisadas',124,181,{size:9,bold:true});
    const columns=key.length>50?4:key.length>25?3:2;
    const perColumn=Math.ceil(key.length/columns);
    const cell=69/columns/(a+1);
    const rowHeight=Math.min(4,74/perColumn);
    const radius=Math.min(.95,cell*.32,rowHeight*.36);
    key.forEach((correct,i)=>{
      const answer=row.answers[i],x=124+Math.floor(i/perColumn)*69/columns,y=188+i%perColumn*rowHeight;
      text(i+1,x,y+.65,{size:5});
      for(let j=0;j<a;j++) {
        const alternative=letters[j];
        doc.setDrawColor(175);
        if(answer===alternative) doc.setFillColor(...(answer===correct?[56,144,72]:[193,61,56]));
        else if(alternative===correct) doc.setFillColor(240,198,77);
        else doc.setFillColor(255);
        doc.circle(x+(j+1.55)*cell,y,radius,'FD');
      }
    });
    text('Verde: acerto · Vermelho: erro',124,268,{size:7});
    text('Amarelo: alternativa correta não marcada',124,273,{size:7});
  }
  for(let i=1;i<=doc.getNumberOfPages();i++) {
    doc.setPage(i);
    text(i,193,282,{size:8,align:'right'});
  }
  doc.save('relatorio.pdf');
}
