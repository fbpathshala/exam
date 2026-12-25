/* Facebook Pathshala — mobile-first result analysis enhancements.
   Keeps the existing Job Care result pipeline and report calculations intact. */
(function(){
 'use strict';
 const $=function(id){return document.getElementById(id)};
 const originalLoadExams=window.loadExams;
 const originalLoadResults=window.loadResults;
 const originalRenderRows=window.renderRows;
 const originalRenderSummary=window.renderSummary;
 const originalDownloadExcel=window.downloadExcel;
 const originalOpenReviewSection=window.openReviewSection;
 const originalApplyFilters=window.applyTopReviewFilters;
 const originalIsPageReviewExam=window.isPageReviewExam;
 let catalog=[];
 let currentSource='job';
 let currentAcademicSubmission=null;
 function category(){return $('topReviewCategory')?.value||'job'}
 function setMessage(t,isError){if(typeof window.setMsg==='function')window.setMsg(t,!!isError);else if($('msg'))$('msg').textContent=t}
 function jobExaminer(e,s){const value=s?.examiner_name||s?.examiner||e.examiner_name||e.examiner||'';return String(value||'নির্ধারিত নয়').trim()}
 function academicExaminer(e){return e.created_by?'একাডেমিক কেয়ার অ্যাডমিন':'নির্ধারিত নয়'}
 function filteredCatalog(){
  const c=category(),n=$('topReviewExaminer')?.value||'';
  return catalog.filter(e=>(c==='all'||e.source===c)&&(!n||e.examinerKey===n));
 }
 function populateCatalog(){
  const visible=catalog.filter(e=>category()==='all'||e.source===category());
  const examiner=$('topReviewExaminer'),exam=$('topReviewExam');
  const oldN=examiner?.value||'',oldE=exam?.value||'';
  const names=[...new Map(visible.map(e=>[e.examinerKey,e.examinerLabel])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'bn'));
  if(examiner){
   examiner.innerHTML='<option value="">সকল পরীক্ষক</option>'+names.map(x=>'<option value="'+esc(x[0])+'">'+esc(x[1])+'</option>').join('');
   examiner.value=names.some(x=>x[0]===oldN)?oldN:'';
  }
  const afterExaminer=visible.filter(e=>!examiner?.value||e.examinerKey===examiner.value);
  if(exam){
   exam.innerHTML='<option value="">পরীক্ষা বাছাই করুন</option>'+afterExaminer.map(e=>'<option value="'+esc(e.value)+'">'+esc(e.title)+'</option>').join('');
   exam.value=afterExaminer.some(e=>e.value===oldE)?oldE:'';
  }
  const internal=$('examSelect');
  if(internal){
   internal.innerHTML='<option value="">পরীক্ষা নির্বাচন করুন</option>'+afterExaminer.map(e=>'<option value="'+esc(e.value)+'">'+esc(e.title)+'</option>').join('');
   internal.value=exam?.value||'';
  }
 }
 async function loadCatalog(){
  try{
   if(originalLoadExams) await originalLoadExams();
   const [jobs,settings,academic]=await Promise.all([
    db.from('exams').select('id,exam_name,examiner_id,created_at').order('id',{ascending:false}),
    db.from('exam_settings').select('exam_id,examiner_name'),
    db.from('academic_care_exams').select('id,title,exam_type,duration_minutes,status,settings,created_by,created_at').order('created_at',{ascending:false})
   ]);
   if(jobs.error)throw jobs.error;
   if(settings.error)throw settings.error;
   if(academic.error)throw academic.error;
   const sm=new Map((settings.data||[]).map(s=>[String(s.exam_id),s]));
   const jobRows=(jobs.data||[]).map(e=>{
    const s=sm.get(String(e.id))||{},name=jobExaminer(e,s);
    return {source:'job',value:String(e.id),id:e.id,title:e.exam_name+' (#'+bn(e.id)+')',examinerKey:'job:'+name,examinerLabel:name,raw:e,settings:s};
   });
   const academicRows=(academic.data||[]).map(e=>{
    const name=academicExaminer(e);
    return {source:'academic',value:'academic:'+e.id,id:e.id,title:e.title||'নামহীন পরীক্ষা',examinerKey:'academic:'+String(e.created_by||'none'),examinerLabel:name,raw:e,settings:e.settings||{}};
   });
   catalog=[...jobRows,...academicRows];
   populateCatalog();
   if($('msg'))$('msg').textContent='বিভাগ, পরীক্ষক ও পরীক্ষার তালিকা প্রস্তুত।';
  }catch(e){
   console.error('Unified result filters failed:',e);
   setMessage('ফিল্টার তালিকা লোড করা যায়নি: '+(e.message||String(e)),true);
  }
 }
 window.loadExams=loadCatalog;
 window.applyTopReviewFilters=function(){
  const chosen=$('topReviewExam')?.value||'';
  if($('examSelect'))$('examSelect').value=chosen;
  if(activeReviewSection==='exam'){
   if(chosen)window.loadResults();
   else $('resultBox')?.classList.add('hidden');
  }else if(activeReviewSection!=='reports'){
   Promise.resolve(window.renderReviewExtra(activeReviewSection)).catch(e=>setMessage(e.message||String(e),true));
  }
 };
 window.resetTopReviewFilters=function(){
  if($('topReviewCategory'))$('topReviewCategory').value='job';
  if($('topReviewExaminer'))$('topReviewExaminer').value='';
  if($('topReviewExam'))$('topReviewExam').value='';
  loadCatalog().then(()=>{if($('examSelect'))$('examSelect').value='';$('resultBox')?.classList.add('hidden')});
 };
 window.isPageReviewExam=function(id,e){
  if(category()==='academic')return false;
  return originalIsPageReviewExam?originalIsPageReviewExam(id,e):true;
 };
 window.loadResults=async function(){
  const value=$('examSelect')?.value||'';
  if(value.indexOf('academic:')===0){currentSource='academic';return loadAcademicResults(value.slice(9))}
  currentSource='job';
  if(value.indexOf('job:')===0)$('examSelect').value=value.slice(4);
  return originalLoadResults?originalLoadResults():undefined;
 };
 async function loadAcademicResults(id){
  setMessage('Academic Care-এর ফলাফল লোড হচ্ছে...',false);
  try{
   const [examR,questionR,submissionR]=await Promise.all([
    db.from('academic_care_exams').select('id,title,exam_type,duration_minutes,status,settings,created_by,created_at').eq('id',id).single(),
    db.from('academic_care_questions').select('id,marks,question_type').eq('exam_id',id).order('sort_order'),
    db.from('academic_care_submissions').select('id,exam_id,student_name,student_contact,answer_text,answer_file_path,mcq_answers,score,total_marks,grading_status,submitted_at,created_at').eq('exam_id',id).order('score',{ascending:false}).order('submitted_at',{ascending:true})
   ]);
   if(examR.error)throw examR.error;
   if(questionR.error)throw questionR.error;
   if(submissionR.error)throw submissionR.error;
   const ex=examR.data,settings=ex.settings||{},questions=questionR.data||[],submissions=submissionR.data||[];
   const questionTotal=questions.reduce((sum,q)=>sum+Number(q.marks||0),0);
   const totalMarks=Number(settings.total_marks||settings.totalMarks||questionTotal||(submissions[0]?.total_marks)||0);
   const passMark=Number(settings.pass_mark||settings.passMark||settings.passing_marks||0);
   const duration=Number(settings.duration_minutes||ex.duration_minutes||0);
   examMeta={id:ex.id,exam_name:ex.title,settings:{total_questions:questions.length,total_marks:totalMarks,pass_mark:passMark,duration_minutes:duration}};
   currentAcademicSubmission=new Map();
   currentRows=submissions.map((s,i)=>{
    const score=Number(s.score||0),max=Number(s.total_marks||totalMarks),passed=passMark>0?score>=passMark:false;
    currentAcademicSubmission.set(String(s.id),s);
    return {id:s.id,student_id:s.id,student_name:s.student_name||'—',facebook_name:'—',district:'—',mobile:s.student_contact||'—',total_questions:questions.length,correct_count:null,wrong_count:null,unanswered_count:null,score,total_marks:max,percentage:max?Number((score/max*100).toFixed(2)):0,passed,grading_status:s.grading_status||'অবস্থা পাওয়া যায়নি',submitted_at:s.submitted_at||s.created_at,rank_no:i+1,answers:[]};
   }).sort((a,b)=>b.score-a.score||new Date(a.submitted_at||0)-new Date(b.submitted_at||0));
   currentRows.forEach((r,i)=>r.rank_no=i+1);
   absentStudents=[];
   $('examTitle').textContent=ex.title+' — Academic Care ফলাফল';
   $('generated').textContent='জমা দেওয়া উত্তরপত্র: '+bn(currentRows.length)+'টি';
   $('absentBox')?.classList.add('hidden');
   renderSummary();renderRows();
   $('resultBox').classList.remove('hidden');
   setMessage(submissions.length?'Academic Care-এর ফলাফল লোড হয়েছে।':'এই পরীক্ষায় এখনো কোনো শিক্ষার্থী উত্তর জমা দেয়নি।',false);
  }catch(e){
   console.error('Academic Care result load failed:',e);
   $('resultBox')?.classList.add('hidden');
   setMessage('Academic Care ফলাফল লোড করা যায়নি: '+(e.message||String(e)),true);
  }
 }
 window.renderSummary=function(){
  const r=currentRows||[],passed=r.filter(x=>x.passed).length,failed=r.filter(x=>x.passed===false).length;
  const total=r.reduce((n,x)=>n+Number(x.score||0),0),average=r.length?total/r.length:0,highest=r.length?Math.max(...r.map(x=>Number(x.score||0))):0;
  const cards=[
   ['অংশগ্রহণকারী',r.length],['অনুপস্থিত',currentSource==='academic'?'—':(absentStudents||[]).length],
   ['উত্তীর্ণ',passed],['অনুত্তীর্ণ',failed],
   ['পাসের হার',r.length&&examMeta?.settings?.pass_mark?((passed/r.length)*100).toFixed(1)+'%':'—'],
   ['গড় নম্বর',r.length?average.toFixed(2):'—'],['সর্বোচ্চ নম্বর',r.length?highest:'—'],
   ['মোট নম্বর',examMeta?.settings?.total_marks||'—']
  ];
  $('summary').innerHTML=cards.map(x=>'<div class="stat"><span>'+x[0]+'</span><b>'+bn(x[1])+'</b></div>').join('');
 };
 window.renderRows=function(){
  if(currentSource!=='academic')return originalRenderRows?originalRenderRows():undefined;
  const r=typeof getFiltered==='function'?getFiltered():currentRows;
  $('rows').innerHTML=r.length?r.map(x=>'<tr><td>'+bn(x.rank_no)+'</td><td class="name">'+esc(x.student_name)+'</td><td>—</td><td>—</td><td>'+esc(x.mobile)+'</td><td>'+bn(x.total_questions)+'</td><td>—</td><td>—</td><td>—</td><td><b>'+bn(x.score)+'</b> / '+bn(x.total_marks)+'</td><td>'+bn(x.percentage)+'%</td><td>'+esc(x.grading_status)+'</td><td>'+formatDate(x.submitted_at)+'</td><td class="detailCol"><button class="actionBtn secondary" onclick="viewAcademicSubmission(\''+esc(x.id)+'\')">👁️ উত্তর দেখুন</button></td></tr>').join(''):'<tr><td colspan="14">এই পরীক্ষায় এখনো কোনো উত্তর জমা পড়েনি।</td></tr>';
 };
 window.viewAcademicSubmission=function(id){
  const s=currentAcademicSubmission?.get(String(id));if(!s)return;
  $('detailTitle').textContent=(s.student_name||'শিক্ষার্থী')+' — জমা দেওয়া উত্তর';
  $('detailInfo').textContent='Academic Care · '+formatDate(s.submitted_at||s.created_at)+' · '+bn(s.score||0)+'/'+bn(s.total_marks||0);
  let body='<div class="detailsBox"><b>যোগাযোগ:</b> '+esc(s.student_contact||'—')+'<br><b>মূল্যায়নের অবস্থা:</b> '+esc(s.grading_status||'—')+'</div>';
  if(s.answer_text)body+='<h3>লিখিত উত্তর</h3><div class="detailsBox">'+esc(s.answer_text).replace(/\n/g,'<br>')+'</div>';
  if(s.answer_file_path)body+='<p><b>সংযুক্ত ফাইলের পথ:</b> '+esc(s.answer_file_path)+'</p>';
  if(s.mcq_answers)body+='<h3>MCQ উত্তরসমূহ</h3><pre style="white-space:pre-wrap;overflow-wrap:anywhere;background:#f7f9fc;padding:12px;border-radius:8px">'+esc(JSON.stringify(s.mcq_answers,null,2))+'</pre>';
  $('detailBody').innerHTML=body;$('detailOverlay').classList.remove('hidden');
 };
 window.downloadExcel=function(){
  if(currentSource!=='academic')return originalDownloadExcel?originalDownloadExcel():undefined;
  const rows=getFiltered(),data=[['মেধা','শিক্ষার্থীর নাম','যোগাযোগ','প্রাপ্ত নম্বর','মোট নম্বর','শতকরা','মূল্যায়নের অবস্থা','জমাদানের সময়'],...rows.map(x=>[x.rank_no,x.student_name,x.mobile,x.score,x.total_marks,x.percentage+'%',x.grading_status,formatDate(x.submitted_at)])];
  const csv='\ufeff'+data.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(examMeta?.exam_name||'academic-result')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 };
 window.openResultPreview=function(){
  if(!$('resultBox')||$('resultBox').classList.contains('hidden')){alert('আগে একটি পরীক্ষা নির্বাচন করুন।');return}
  let overlay=$('resultPreviewOverlay');
  if(!overlay){
   overlay=document.createElement('div');overlay.id='resultPreviewOverlay';overlay.className='result-preview-overlay';
   overlay.innerHTML='<div class="result-preview-modal"><div class="result-preview-head noPrint"><div><h2 style="margin:0">সম্পূর্ণ ফলাফল প্রিভিউ</h2><small>প্রিন্টের আগে পুরো রিপোর্ট দেখে নিন।</small></div><div><button onclick="printResultPreview()">🖨️ এই প্রিভিউ প্রিন্ট</button><button class="secondary" onclick="closeResultPreview()">বন্ধ</button></div></div><div id="resultPreviewContent" class="result-preview-content"></div></div>';
   document.body.appendChild(overlay);
  }
  const clone=$('resultBox').cloneNode(true);clone.classList.remove('hidden');
  clone.querySelectorAll('.noPrint,.detailCol').forEach(el=>el.remove());
  clone.querySelectorAll('button').forEach(el=>el.remove());
  clone.querySelectorAll('input,select').forEach(el=>el.remove());
  clone.querySelectorAll('tr').forEach(tr=>{if(!tr.children.length)tr.remove()});
  const title='<div style="text-align:center;margin:0 0 14px"><h2>'+esc(examMeta?.exam_name||'পরীক্ষার ফলাফল')+'</h2><p>ফলাফল পর্যালোচনা · প্রস্তুতের সময়: '+formatDate(new Date().toISOString())+'</p></div>';
  $('resultPreviewContent').innerHTML=title+clone.innerHTML;
  overlay.classList.remove('hidden');
 };
 window.closeResultPreview=function(){$('resultPreviewOverlay')?.classList.add('hidden');document.body.classList.remove('printing-result-preview')};
 window.printResultPreview=function(){document.body.classList.add('printing-result-preview');window.print()};
 window.addEventListener('afterprint',function(){document.body.classList.remove('printing-result-preview')});
 window.openReviewSection=function(key,shouldScroll){
  if(key!=='reports'){
   const result=originalOpenReviewSection?originalOpenReviewSection(key,shouldScroll):undefined;
   if(['overall','custom','answers','export'].includes(key))document.querySelector('[data-section="reports"]')?.classList.add('active');
   return result;
  }
  activeReviewSection='reports';
  $('reviewExam')?.classList.add('hidden');
  $('reviewExtra')?.classList.remove('hidden');
  document.querySelectorAll('.reviewSections button').forEach(b=>b.classList.toggle('active',b.dataset.section==='reports'));
  $('sectionNotice').textContent='অন্যান্য রিপোর্ট প্রয়োজন অনুযায়ী এখান থেকে খুলুন।';
  $('reviewExtra').innerHTML='<h2>অন্যান্য রিপোর্ট ও ডাউনলোড</h2><p>নিচের প্রয়োজনীয় রিপোর্টটি নির্বাচন করুন।</p><div class="reviewSections report-submenu"><button onclick="openReviewSection(\'overall\')">🏆 সম্মিলিত মেধাতালিকা</button><button onclick="openReviewSection(\'custom\')">🧾 কাস্টম রেজাল্ট শিট</button><button onclick="openReviewSection(\'answers\')">📄 উত্তরপত্র ও বিস্তারিত রিপোর্ট</button><button onclick="openReviewSection(\'export\')">📥 রিপোর্ট ও ডেটা এক্সপোর্ট</button></div>';
  if(shouldScroll!==false)$('reviewExtra').scrollIntoView({behavior:'smooth',block:'start'});
 };
 function onCategoryChange(){if($('topReviewExaminer'))$('topReviewExaminer').value='';if($('topReviewExam'))$('topReviewExam').value='';loadCatalog().then(()=>{if($('examSelect'))$('examSelect').value='';$('resultBox')?.classList.add('hidden');if(activeReviewSection!=='exam'&&activeReviewSection!=='reports')return window.renderReviewExtra(activeReviewSection)})}
 function onExaminerChange(){if($('topReviewExam'))$('topReviewExam').value='';loadCatalog().then(()=>{if($('examSelect'))$('examSelect').value='';$('resultBox')?.classList.add('hidden');if(activeReviewSection!=='exam'&&activeReviewSection!=='reports')return window.renderReviewExtra(activeReviewSection)})}
 function onExamChange(){const value=$('topReviewExam')?.value||'';if($('examSelect'))$('examSelect').value=value;if(activeReviewSection==='exam'){if(value)window.loadResults();else $('resultBox')?.classList.add('hidden')}else if(activeReviewSection!=='reports'){Promise.resolve(window.renderReviewExtra(activeReviewSection)).catch(e=>setMessage(e.message||String(e),true))}}
 if($('topReviewCategory'))$('topReviewCategory').addEventListener('change',onCategoryChange);
 if($('topReviewExaminer')){
  if(originalApplyFilters)$('topReviewExaminer').removeEventListener('change',originalApplyFilters);
  $('topReviewExaminer').addEventListener('change',onExaminerChange);
 }
 if($('topReviewExam')){
  if(originalApplyFilters)$('topReviewExam').removeEventListener('change',originalApplyFilters);
  $('topReviewExam').addEventListener('change',onExamChange);
 }
 document.querySelectorAll('.reviewSections button[data-section]').forEach(b=>b.addEventListener('click',function(){document.querySelectorAll('.reviewSections button').forEach(x=>x.classList.remove('active'));b.classList.add('active')}));
 const oldType=$('topReviewType');if(oldType)oldType.remove();
 if($('topReviewCategory'))$('topReviewCategory').value='job';
 loadCatalog();
})();