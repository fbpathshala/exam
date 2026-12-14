(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  let categories = [];
  let folders = [];
  let subjects = [];
  let qs = [];
  // Holds selected full question records across multiple categories/folders/sets.
  const selectedQuestions = new Map();
  let activeQuestionType = "mcq";

  const say = (id, message) => { $(id).textContent = message; };
  const db = () => window.db;
  const bn = value => String(value ?? "").replace(/[0-9]/g, d => "০১২৩৪৫৬৭৮৯"[d]);
  const questionText = q => q.question_text ?? q.question ?? q.text ?? "প্রশ্ন";
  const selectedSubject = () => String($("subjectSelect").value || "").trim();

  function optionsFor(q) {
    const fields = [
      ["ক", q.option_a ?? q.option_1 ?? q.option1],
      ["খ", q.option_b ?? q.option_2 ?? q.option2],
      ["গ", q.option_c ?? q.option_3 ?? q.option3],
      ["ঘ", q.option_d ?? q.option_4 ?? q.option4]
    ];
    const columns = fields.filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "");
    if (columns.length) return columns;
    if (Array.isArray(q.options)) {
      return q.options.map((o, i) => [
        ["ক", "খ", "গ", "ঘ"][i] || String(i + 1),
        typeof o === "string" ? o : (o?.text ?? o?.value ?? "")
      ]).filter(([, v]) => String(v).trim() !== "");
    }
    return [];
  }

  function visibleQuestions() {
    return qs.filter(q => {
      const type = String(q.question_type || "mcq").trim().toLowerCase();
      if (type !== activeQuestionType) return false;
      const subjectId = selectedSubject();
      return !subjectId || String(q.subject_id ?? "") === subjectId;
    }).sort((a, b) => {
      const an = a.question_number == null || a.question_number === "" ? Infinity : Number(a.question_number);
      const bnValue = b.question_number == null || b.question_number === "" ? Infinity : Number(b.question_number);
      if (an !== bnValue) return an - bnValue;
      return Number(a.id) - Number(b.id);
    });
  }

  function count() {
    const visible = visibleQuestions();
    const selectedOfType = [...selectedQuestions.values()].filter(q =>
      String(q.question_type || "mcq").trim().toLowerCase() === activeQuestionType
    ).length;
    say("selectedQuestionCount", `নির্বাচিত প্রশ্ন: ${bn(selectedOfType)}টি`);
    const typeLabel = activeQuestionType === "cq" ? "লিখিত CQ" : "MCQ";
    say("questionCount", `${typeLabel}: ${bn(visible.length)}টি দেখানো হচ্ছে | সব সোর্স মিলিয়ে নির্বাচিত: ${bn(selectedOfType)}টি`);
  }

  function render() {
    const root = $("questionList");
    root.replaceChildren();
    visibleQuestions().forEach((q, index) => {
      const label = document.createElement("label");
      label.className = "question";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = selectedQuestions.has(String(q.id));
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) selectedQuestions.set(String(q.id), q);
        else selectedQuestions.delete(String(q.id));
        count();
      });

      const content = document.createElement("span");
      content.className = "question-content";
      const tag = document.createElement("span");
      tag.textContent = activeQuestionType === "cq" ? "CQ — লিখিত" : "MCQ — বহুনির্বাচনী";
      tag.style.cssText = "display:inline-block;font-size:12px;font-weight:800;padding:2px 7px;border-radius:6px;background:" +
        (activeQuestionType === "cq" ? "#fff7ed;color:#9a3412" : "#eff6ff;color:#1d4ed8") + ";margin-bottom:5px";
      content.append(tag);

      const stem = document.createElement("span");
      stem.className = "question-stem";
      const originalNumber = q.question_number == null || q.question_number === "" ? index + 1 : q.question_number;
      stem.textContent = `${bn(originalNumber)}। ${questionText(q)}`;
      content.append(stem);

      const opts = optionsFor(q);
      if (activeQuestionType !== "cq" && opts.length) {
        const box = document.createElement("div");
        box.className = "question-options";
        opts.forEach(([letter, value]) => {
          const item = document.createElement("div");
          item.className = "question-option";
          item.textContent = `${letter}. ${value}`;
          box.append(item);
        });
        content.append(box);
      }
      label.append(checkbox, content);
      root.append(label);
    });
    count();
  }

  function resetSets(message = "আগে সাব-ক্যাটাগরি নির্বাচন করুন") {
    const select = $("setSelect");
    select.replaceChildren(new Option(message, ""));
    select.disabled = true;
  }
  function resetQuestions(message = "প্রশ্নের সেট নির্বাচন করুন।") {
    // Clear only the currently displayed source. Keep selectedQuestions intact.
    qs = [];
    $("questionList").replaceChildren();
    say("questionMessage", message);
    count();
  }
  function resetFolders(message = "আগে ক্যাটাগরি নির্বাচন করুন") {
    const select = $("folderSelect");
    select.replaceChildren(new Option(message, ""));
    select.disabled = true;
  }

  async function loadFolders() {
    const category = $("categorySelect").value;
    resetFolders();
    resetSets();
    resetQuestions("অন্য সোর্স বেছে নিন; আগের নির্বাচিত প্রশ্ন অক্ষত থাকবে।");
    if (!category) return;
    const categoryRow = categories.find(x => String(x.id) === String(category));
    const categoryName = categoryRow?.name ?? "";
    const matching = folders.filter(folder =>
      String(folder.category_id ?? "") === String(category) ||
      String(folder.sub_category ?? "").trim() === String(categoryName).trim()
    );
    if (!matching.length) {
      resetFolders("এই ক্যাটাগরিতে সাব-ক্যাটাগরি নেই");
      say("questionMessage", "নির্বাচিত ক্যাটাগরিতে কোনো সাব-ক্যাটাগরি পাওয়া যায়নি।");
      return;
    }
    matching.forEach(folder => $("folderSelect").add(new Option(folder.folder_name, folder.id)));
    $("folderSelect").disabled = false;
  }

  async function loadSets() {
    const folderId = $("folderSelect").value;
    resetSets();
    resetQuestions("সেট নির্বাচন করুন; আগের নির্বাচিত প্রশ্ন অক্ষত থাকবে।");
    if (!folderId) return;
    try {
      const result = await db().from("question_bank_sets").select("id,set_name")
        .eq("folder_id", Number(folderId)).order("set_name");
      if (result.error) throw result.error;
      const select = $("setSelect");
      select.replaceChildren(new Option("সেট নির্বাচন করুন", ""));
      (result.data || []).forEach(item => select.add(new Option(item.set_name, item.id)));
      select.disabled = false;
      if (!result.data?.length) resetSets("এই ফোল্ডারে কোনো সেট নেই");
    } catch (error) {
      resetSets("সেট লোড হয়নি");
      say("questionMessage", "সেট লোড হয়নি: " + error.message);
    }
  }

  async function fetchAllQuestions(queryBuilder) {
    const pageSize = 1000;
    const rows = [];
    for (let from = 0; ; from += pageSize) {
      const result = await queryBuilder().range(from, from + pageSize - 1);
      if (result.error) throw result.error;
      const page = result.data || [];
      rows.push(...page);
      if (page.length < pageSize) break;
    }
    return rows;
  }

  async function loadQuestionList() {
    try {
      const subjectId = selectedSubject();
      say("questionMessage", subjectId
        ? "পুরো প্রশ্নব্যাংকে নির্বাচিত বিষয়ের প্রশ্ন খোঁজা হচ্ছে..."
        : "নির্বাচিত সেটের প্রশ্ন লোড হচ্ছে...");
      let rows;
      if (subjectId) {
        // Global subject mode: intentionally no category/folder/set constraint.
        rows = await fetchAllQuestions(() => db().from("questions").select("*")
          .eq("subject_id", Number(subjectId))
          .order("question_number", { ascending: true, nullsFirst: false })
          .order("id", { ascending: true }));
      } else {
        const setId = $("setSelect").value;
        if (!setId) throw new Error("বিষয় ফিল্টার দিয়ে পুরো ব্যাংক খুঁজুন, অথবা ক্যাটাগরি, সাব-ক্যাটাগরি ও সেট নির্বাচন করুন।");
        rows = await fetchAllQuestions(() => db().from("questions").select("*")
          .eq("set_id", Number(setId))
          .order("question_number", { ascending: true, nullsFirst: false })
          .order("id", { ascending: true }));
      }
      qs = rows;
      render();
      say("questionMessage", qs.length
        ? (subjectId
          ? "পুরো ওয়েবসাইটের সব ক্যাটাগরি/ফোল্ডার/সেট থেকে এই বিষয়ের প্রশ্ন দেখানো হয়েছে। অন্য সোর্সে গিয়ে আরও প্রশ্ন যোগ করতে পারবেন; আগের নির্বাচন থাকবে।"
          : "এই সোর্সের প্রশ্ন দেখানো হয়েছে। অন্য ক্যাটাগরি/ফোল্ডার/সেট থেকে আরও প্রশ্ন যোগ করতে পারবেন; আগের নির্বাচন থাকবে।")
        : "এই ফিল্টারে কোনো প্রশ্ন পাওয়া যায়নি।");
    } catch (error) {
      say("questionMessage", "প্রশ্ন লোড হয়নি: " + error.message);
    }
  }

  async function init() {
    try {
      if (!db()) throw new Error("Supabase সংযোগ পাওয়া যায়নি।");
      // Question-bank data is intentionally protected by Supabase RLS.
      // Require the shared central-admin session before loading private sources.
      const authResult = await db().auth.getSession();
      if (authResult.error) throw authResult.error;
      if (!authResult.data?.session?.user) {
        say("questionMessage", "প্রশ্নব্যাংক দেখতে আগে কেন্দ্রীয় অ্যাডমিনে লগইন করুন।");
        const message = $("createMessage");
        message.replaceChildren();
        const note = document.createElement("span");
        note.textContent = "এই পেজে প্রশ্ন, ফোল্ডার ও বিষয় শুধু লগইন করা অ্যাডমিন দেখতে পারবেন। ";
        const link = document.createElement("a");
        link.href = "https://fbpathshala.github.io/home.html";
        link.textContent = "কেন্দ্রীয় অ্যাডমিন লগইন খুলুন";
        link.style.cssText = "font-weight:700;text-decoration:underline";
        message.append(note, link);
        document.querySelectorAll("#examName, #duration, #marks, #negative, #passMark, #categorySelect, #folderSelect, #setSelect, #questionTypeSelect, #subjectSelect, #loadQuestions, #selectAll, #clearAll, #randomQuestionCount, #randomSelect, #createExam").forEach(el => { el.disabled = true; });
        return;
      }
      const stickyStyle = document.createElement("style");
      stickyStyle.id = "multi-source-exam-selection-style";
      stickyStyle.textContent = ".selected-question-counter{position:sticky;top:8px;z-index:40;display:block;width:max-content;max-width:100%;box-shadow:0 4px 14px rgba(15,23,42,.12)}#questionCount{position:relative;z-index:1}.question-options{grid-template-columns:repeat(2,minmax(0,1fr))}@media(max-width:600px){.question-options{grid-template-columns:1fr}}";
      document.head.append(stickyStyle);
      const help = document.querySelectorAll(".card")[1]?.querySelector(".hint");
      if (help) help.textContent = "একাধিক ক্যাটাগরি/ফোল্ডার/সেট থেকে প্রশ্ন দেখুন—প্রতিটি সোর্সের নির্বাচিত প্রশ্ন জমা থাকবে। বিষয় নির্বাচন করলে পুরো প্রশ্নব্যাংকের সব সোর্স থেকে ওই বিষয়ের প্রশ্ন আসবে। কাউন্টার স্ক্রল করলেও উপরে থাকবে।";
      const categoryResult = await db().from("question_bank_categories").select("id,name").order("name");
      if (categoryResult.error) throw categoryResult.error;
      categories = categoryResult.data || [];
      const categorySelect = $("categorySelect");
      categorySelect.replaceChildren(new Option("ক্যাটাগরি নির্বাচন করুন", ""));
      categories.forEach(x => categorySelect.add(new Option(x.name, String(x.id))));
      categorySelect.selectedIndex = 0;
      categorySelect.value = "";

      const folderResult = await db().from("question_bank_folders")
        .select("id,folder_name,category_id,sub_category").order("folder_name");
      if (folderResult.error) throw folderResult.error;
      folders = folderResult.data || [];

      const subjectResult = await db().from("subjects").select("id,name").order("name");
      if (subjectResult.error) throw subjectResult.error;
      subjects = subjectResult.data || [];
      const subjectSelect = $("subjectSelect");
      subjectSelect.replaceChildren(new Option("সব বিষয় (সোর্স অনুযায়ী)", ""));
      subjects.forEach(subject => subjectSelect.add(new Option(subject.name, String(subject.id))));

      $("categorySelect").addEventListener("change", loadFolders);
      $("folderSelect").addEventListener("change", loadSets);
      $("setSelect").addEventListener("change", () => resetQuestions("প্রশ্ন দেখুন চাপুন; আগের সোর্সের নির্বাচন থাকবে।"));

      $("questionTypeSelect").addEventListener("change", () => {
        activeQuestionType = $("questionTypeSelect").value === "cq" ? "cq" : "mcq";
        // Keep selections from both types in the map; createExam filters by activeQuestionType.
        // Switching the view must never silently discard previously selected questions.
        render();
        say("questionMessage", "প্রশ্নের ধরন বদলেছে। MCQ ও CQ-এর নির্বাচন আলাদা থাকবে; আগের নির্বাচন অক্ষত আছে।");
      });
      subjectSelect.addEventListener("change", () => {
        resetQuestions(subjectSelect.value
          ? "বিষয় নির্বাচন করা হয়েছে। ‘প্রশ্ন দেখুন’ চাপলে পুরো প্রশ্নব্যাংক থেকে এই বিষয়ের প্রশ্ন আসবে।"
          : "সব বিষয় নির্বাচন করা হয়েছে। নির্দিষ্ট সোর্স থেকে প্রশ্ন দেখতে ক্যাটাগরি/ফোল্ডার/সেট নির্বাচন করুন।");
      });

      $("loadQuestions").addEventListener("click", loadQuestionList);
      $("selectAll").addEventListener("click", () => {
        visibleQuestions().forEach(q => selectedQuestions.set(String(q.id), q));
        render();
      });
      $("clearAll").addEventListener("click", () => {
        selectedQuestions.clear();
        render();
        say("questionMessage", "সব সোর্স থেকে নির্বাচিত প্রশ্ন বাতিল করা হয়েছে।");
      });
      $("randomSelect").addEventListener("click", () => {
        const requested = Number($("randomQuestionCount").value);
        if (!Number.isInteger(requested) || requested < 1) {
          return say("questionMessage", "র‍্যান্ডম প্রশ্নসংখ্যা ১ বা তার বেশি পূর্ণসংখ্যা হতে হবে।");
        }
        const pool = visibleQuestions().filter(q => !selectedQuestions.has(String(q.id)));
        if (!pool.length) {
          return say("questionMessage", "এই ফিল্টারে নতুন করে নির্বাচন করার মতো প্রশ্ন নেই।");
        }
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        const picked = pool.slice(0, Math.min(requested, pool.length));
        picked.forEach(q => selectedQuestions.set(String(q.id), q));
        render();
        say("questionMessage", picked.length === requested
          ? `${bn(picked.length)}টি র‍্যান্ডম প্রশ্ন যোগ হয়েছে। অন্য বিষয়/সোর্স বেছে আরও প্রশ্ন যোগ করতে পারবেন।`
          : `এই ফিল্টারে আরও ${bn(pool.length)}টি প্রশ্ন ছিল; তার সবগুলো যোগ করা হয়েছে (চাওয়া হয়েছিল ${bn(requested)}টি)।`);
      });
      $("createExam").addEventListener("click", createExam);

      activeQuestionType = $("questionTypeSelect").value === "cq" ? "cq" : "mcq";
      count();
      say("questionCount", "MCQ/CQ নির্বাচন করুন। বিষয় বাছলে পুরো প্রশ্নব্যাংকে খোঁজা হবে; বিষয় না বাছলে ক্যাটাগরি/সেট অনুযায়ী প্রশ্ন দেখাবে।");
    } catch (error) {
      say("createMessage", "ডেটাবেজ লোড হয়নি: " + error.message);
    }
  }

  async function createExam() {
    const name = $("examName").value.trim();
    const duration = Number($("duration").value);
    const marks = Number($("marks").value);
    const negative = Number($("negative").value);
    const pass = Number($("passMark").value);
    const selected = [...selectedQuestions.values()].filter(q =>
      String(q.question_type || "mcq").trim().toLowerCase() === activeQuestionType
    );
    if (!name) return say("createMessage", "পরীক্ষার নাম লিখুন।");
    if (!selected.length) return say("createMessage", "এক বা একাধিক সোর্স থেকে অন্তত একটি প্রশ্ন নির্বাচন করুন।");
    if (!Number.isInteger(duration) || duration < 1 ||
        ![marks, negative, pass].every(v => Number.isFinite(v) && v >= 0)) {
      return say("createMessage", "সময় ও নম্বর সঠিকভাবে লিখুন।");
    }
    const button = $("createExam");
    button.disabled = true;
    let examId;
    try {
      say("createMessage", "পরীক্ষা তৈরি হচ্ছে...");
      const examResult = await db().from("exams").insert({
        exam_name: name, total_questions: selected.length,
        marks_per_question: marks, negative_mark: negative, pass_mark: pass
      }).select("id").single();
      if (examResult.error) throw examResult.error;
      examId = examResult.data.id;

      const settingsResult = await db().from("exam_settings").upsert({
        exam_id: examId, duration_minutes: duration, marks_per_question: marks,
        negative_mark: negative, pass_mark: pass, total_questions: selected.length,
        total_marks: selected.length * marks
      }, { onConflict: "exam_id" });
      if (settingsResult.error) throw settingsResult.error;

      const questionResult = await db().from("exam_questions").insert(selected.map((q, i) => ({
        exam_id: examId, question_id: q.id, question_order: i + 1,
        marks, negative_mark: negative
      })));
      if (questionResult.error) throw questionResult.error;

      say("createMessage", "পরীক্ষা তৈরি হয়েছে। পরীক্ষা ব্যবস্থাপনায় নেওয়া হচ্ছে...");
      location.href = "exam-manager.html?exam=" + encodeURIComponent(examId);
    } catch (error) {
      let cleanupOk = true;
      if (examId) {
        for (const table of ["exam_questions", "exam_settings"]) {
          try { const r = await db().from(table).delete().eq("exam_id", examId); if (r.error) cleanupOk = false; }
          catch (_) { cleanupOk = false; }
        }
        try { const r = await db().from("exams").delete().eq("id", examId); if (r.error) cleanupOk = false; }
        catch (_) { cleanupOk = false; }
      }
      const suffix = !examId ? "" : cleanupOk
        ? " অসম্পূর্ণ পরীক্ষার রেকর্ড পরিষ্কার করা হয়েছে।"
        : " অসম্পূর্ণ রেকর্ড পরিষ্কার করা যায়নি। Exam ID: " + examId + "।";
      say("createMessage", "পরীক্ষা তৈরি করা যায়নি: " + error.message + suffix);
    } finally {
      button.disabled = false;
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
