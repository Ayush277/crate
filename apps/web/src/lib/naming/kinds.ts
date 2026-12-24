/** Something Crate knows the usual name of: what always says so, and what goes with it. */
export interface Kind {
  name: string | ((found: string) => string);
  strong: RegExp;
  hints?: RegExp;
  /** Enough of the hints name it even when it never says what it is, as with most CVs. */
  hintsAlone?: boolean;
  /** Has to be there too when only the hints name it. */
  needs?: RegExp;
  /** Its own title says more than its kind, as with a project report. */
  titled?: boolean;
  /** What tells two of them apart, in the order it's written. */
  detail?: ("person" | "org" | "month" | "number")[];
}

const first = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** Closest meaning first: where two fit equally well, the earlier one is used. */
export const KINDS: Kind[] = [
  { name: "Shortlisted candidates", strong: /short-?\s?list(ed|ing)?\b/i, hints: /\b(round|interview|online test|eligible|roll no|candidates?|branch|venue|reporting time)\b/gi, detail: ["org", "month"] },
  { name: "Selected candidates", strong: /\b(selected (candidates|students|applicants)|(final )?selection list|list of selected)\b/i, hints: /\b(offer|joining|roll no|candidates?|branch|package|ctc)\b/gi, detail: ["org", "month"] },
  { name: "Merit list", strong: /\b(merit|rank) list\b/i, hints: /\b(rank|category|score|marks|roll no|application no)\b/gi, detail: ["org", "month"] },
  { name: "Rental agreement", strong: /\b(rent(al)?|lease|tenancy|leave (and|&) licen[cs]e)\s+(agreement|deed|contract)\b/i, hints: /\b(landlord|tenant|lessor|lessee|licensor|licensee|monthly rent|security deposit|premises|notice period|house owner)\b/gi, hintsAlone: true, detail: ["month"] },
  { name: "Rent receipt", strong: /\b(house )?rent receipt\b/i, hints: /\b(landlord|tenant|received|pan)\b/gi, detail: ["month"] },
  { name: "Sale deed", strong: /\b(sale deed|deed of sale|agreement (to sell|for sale))\b/i, hints: /\b(vendor|purchaser|schedule property|stamp duty|registration)\b/gi, detail: ["month"] },
  { name: "Affidavit", strong: /\baffidavit\b/i, hints: /\b(deponent|solemnly|notary|sworn)\b/gi, detail: ["person"] },
  { name: "Non-disclosure agreement", strong: /\bnon-?\s?disclosure agreement\b/i, hints: /\b(confidential information|disclosing party|receiving party)\b/gi, detail: ["org"] },
  { name: (m) => first(m), strong: /\b(service|employment|partnership|loan|franchise|consulting|consultancy|licen[cs]e|shareholders?|vendor|freelance) agreement\b/i, hints: /\b(party|parties|whereas|termination|governing law|hereinafter|in witness)\b/gi, detail: ["org", "month"] },
  { name: "Offer letter", strong: /\b(offer letter|letter of offer|offer of (employment|appointment|internship)|appointment letter|pleased to offer you)\b/i, hints: /\b(joining|ctc|compensation|designation|probation|stipend|salary)\b/gi, detail: ["org", "person"] },
  { name: (m) => first(m), strong: /\b(experience|relieving|recommendation|resignation) (letter|certificate)\b/i, hints: /\b(tenure|employed|worked|designation|last working day)\b/gi, detail: ["org", "person"] },
  { name: "Salary slip", strong: /\b((salary|pay) ?slip|payslip|pay ?stub|salary statement)\b/i, hints: /\b(net pay|gross|deductions|basic|provident fund|hra|employee (id|code|no)|uan)\b/gi, detail: ["org", "month"] },
  { name: "Bank statement", strong: /\b((bank|account) statement|statement of (bank )?account)\b/i, hints: /\b(debit|credit|balance|ifsc|withdrawals?|deposits?|closing balance|opening balance|narration)\b/gi, hintsAlone: true, detail: ["org", "month"] },
  { name: (m) => first(m), strong: /\b(electricity|water|gas|phone|mobile|broadband|internet|credit card|hospital) (bill|statement)\b/i, hints: /\b(due date|amount due|consumer no|units|billing period|bill date)\b/gi, detail: ["org", "month"] },
  { name: "Purchase order", strong: /\bpurchase order\b/i, hints: /\b(vendor|ship to|delivery|qty|unit price|hsn)\b/gi, detail: ["org", "month"] },
  { name: "Quotation", strong: /\b(quotation|price quote|estimate for)\b/i, hints: /\b(valid(ity)?|qty|unit price|terms|gst)\b/gi, detail: ["org", "month"] },
  { name: "Invoice", strong: /\b(tax |proforma |sales |commercial )?invoice\b/i, hints: /\b(gstin|sub-?total|total due|bill(ed)? to|hsn|cgst|sgst|igst|qty|amount due|due date)\b/gi, detail: ["org", "number"] },
  { name: (m) => first(m), strong: /\b(payment|fee|cash|donation|premium) receipt\b/i, hints: /\b(paid|received|transaction (id|no)|payment mode|receipt no|amount)\b/gi, detail: ["org", "month"] },
  { name: "Receipt", strong: /\breceipt\b/i, hints: /\b(paid|total|cash|change|transaction (id|no)|payment mode|receipt no|card)\b/gi, detail: ["org", "month"] },
  { name: "Resume", strong: /\b(curriculum vitae|resum[eé]|résumé|bio-?data)\b/i, hints: /\b(education|skills|experience|projects?|internships?|linkedin|github|objective|certifications?|achievements|hobbies|languages known)\b/gi, hintsAlone: true, needs: /@/, detail: ["person"] },
  { name: "Cover letter", strong: /\b(cover letter|(applying|apply|application) for the (position|role|post))\b/i, hints: /\b(sincerely|hiring manager|opportunity|enclosed)\b/gi, detail: ["person"] },
  { name: "Admit card", strong: /\b(admit card|hall ticket)\b/i, hints: /\b(exam(ination)? cent(re|er)|roll no|reporting time|candidate)\b/gi, detail: ["person", "month"] },
  { name: "Marksheet", strong: /\b(marks? ?sheet|statement of marks|grade (card|sheet|report)|academic transcript|memorandum of marks|report card)\b/i, hints: /\b(cgpa|sgpa|semester|grade|credits|roll no|marks obtained|result|pass)\b/gi, detail: ["person", "month"] },
  { name: "Seating plan", strong: /\bseating (plan|arrangement)\b/i, hints: /\b(room|bench|roll no|block|hall)\b/gi, detail: ["month"] },
  { name: "Exam timetable", strong: /\b(date ?sheet|exam(ination)? (schedule|time ?table)|schedule of examinations?)\b/i, hints: /\b(paper|subject|semester|session|forenoon|afternoon)\b/gi, detail: ["org", "month"] },
  { name: "Timetable", strong: /\b(time ?table|class schedule|class routine)\b/i, hints: /\b(monday|tuesday|wednesday|thursday|friday|period|lab|lunch|room)\b/gi, detail: ["month"] },
  { name: "Question paper", strong: /\b(question paper|answer (all|any)\b.{0,20}\bquestions|max(imum)?\.? marks)\b/i, hints: /\b(time|section [a-c]|part [a-c]|marks|semester|examination)\b/gi, detail: ["month"] },
  { name: "Syllabus", strong: /\bsyllabus\b/i, hints: /\b(unit|credits|course outcomes?|text ?books?|reference books?|semester)\b/gi },
  { name: "Certificate", strong: /\b(this is to certify|certificate of|certify that|is awarded to|has successfully completed)\b/i, hints: /\b(awarded|completed|presented|participat\w+|course|signature)\b/gi, detail: ["person"] },
  { name: "Ticket", strong: /\b(e-?ticket|boarding pass|travel itinerary|booking confirmation|electronic reservation slip)\b/i, hints: /\b(pnr|passengers?|departure|arrival|flight|train|seat|coach|berth|gate)\b/gi, hintsAlone: true, detail: ["person", "month"] },
  { name: "Medical report", strong: /\b(lab(oratory)?|blood|pathology|diagnostic|medical|radiology|x-?ray|mri|ct|ultrasound)( \w+)? report\b/i, hints: /\b(h(a)?emoglobin|patient|specimen|reference range|referred by|impression|sample|platelets?)\b/gi, detail: ["person", "month"] },
  { name: "Prescription", strong: /\bprescription\b/i, hints: /\b(tablets?|tab|capsules?|dosage|patient|doctor|dr)\b/gi, detail: ["person", "month"] },
  { name: "Insurance policy", strong: /\b(insurance policy|policy schedule|certificate of insurance|policy document)\b/i, hints: /\b(premium|insured|nominee|sum (insured|assured)|policy no|coverage)\b/gi, detail: ["org", "month"] },
  { name: "Income tax papers", strong: /\b(income tax return|form (no\.? ?)?16\b|itr-?\s?[1-7v]\b|assessment year)/i, hints: /\b(pan|tds|taxable income|refund|deduct(or|ee)|acknowledgement)\b/gi, detail: ["person"] },
  { name: "Meeting notes", strong: /\b(minutes of (the )?meeting|meeting (minutes|notes))\b/i, hints: /\b(agenda|attendees|present|action items?|next meeting|decisions?)\b/gi, detail: ["month"] },
  { name: "Attendance", strong: /\battendance\b/i, hints: /\b(present|absent|roll no|total classes|percentage|leave)\b/gi, detail: ["month"] },
  { name: "Price list", strong: /\b(price list|rate (list|card|chart)|tariff card)\b/i, hints: /\b(mrp|price|rate|item|product|discount)\b/gi, detail: ["org", "month"] },
  { name: "Stock list", strong: /\b((stock|inventory) (list|report|register|sheet|summary)|closing stock)\b/i, hints: /\b(sku|qty|quantity|item|warehouse|reorder|in stock)\b/gi, detail: ["month"] },
  { name: "Balance sheet", strong: /\bbalance sheet\b/i, hints: /\b(assets|liabilities|equity|reserves|current)\b/gi, detail: ["org", "month"] },
  { name: "Profit and loss", strong: /\b(profit (and|&) loss|income statement)\b/i, hints: /\b(revenue|expenses|net profit|gross profit|ebitda)\b/gi, detail: ["org", "month"] },
  { name: "Expenses", strong: /\b(expenses? (sheet|report|list|tracker)|monthly expenses|expenditure)\b/i, hints: /\b(food|travel|rent|category|amount|total)\b/gi, detail: ["month"] },
  { name: "Sales report", strong: /\bsales (report|register|data|summary)\b/i, hints: /\b(units|region|revenue|customer|orders?|target)\b/gi, detail: ["org", "month"] },
  { name: "Guest list", strong: /\bguest list\b/i, detail: ["month"] },
  { name: "Holiday list", strong: /\b(holiday list|list of holidays)\b/i, detail: ["org", "month"] },
  { name: (m) => first(m), strong: /\b(application|registration|admission|enrol?ment|nomination|consent|feedback) form\b/i, hints: /\b(applicant|signature|date of birth|father'?s name|address)\b/gi, detail: ["org"] },
  { name: (m) => first(m), strong: /\b(user|instruction|owner'?s|installation) (manual|guide)\b/i, hints: /\b(warranty|safety|install|troubleshooting|warning)\b/gi, titled: true, detail: ["org"] },
  { name: (m) => first(m), strong: /\b(project|internship|training|seminar|lab|annual|audit) report\b/i, hints: /\b(submitted by|guide|abstract|introduction|conclusion|bachelor|acknowledgement)\b/gi, titled: true, detail: ["org"] },
  { name: (m) => first(m), strong: /\b(business|project|research) (plan|proposal)\b/i, hints: /\b(objective|budget|market|timeline|scope|deliverables)\b/gi, titled: true, detail: ["org"] },
];

/** Lists that say what they are only by their columns. All of a rule's patterns must be there. */
export const COLUMNS: { name: string; has: RegExp[] }[] = [
  { name: "Attendance", has: [/\b(present|absent|attendance)\b/] },
  { name: "Bank statement", has: [/\b(debit|withdrawals?)\b/, /\b(credit|deposits?)\b/, /\bbalance\b/] },
  { name: "Form responses", has: [/\btimestamp\b/] },
  { name: "Marks list", has: [/\b(name|roll|student|usn|enrol\w*)\b/, /\b(marks?|grade|score|percentage|total marks)\b/] },
  { name: "Salary list", has: [/\b(name|employee)\b/, /\b(salary|net pay|gross|basic pay|ctc)\b/] },
  { name: "Candidate list", has: [/\b(name|candidate)\b/, /\b(interview|round|applied for|notice period|current company)\b/] },
  { name: "Student list", has: [/\b(name|student)\b/, /\b(roll|enrol\w*|usn|reg(istration)?( ?no)?|branch|semester|section|cgpa|admission no)\b/] },
  { name: "Employee list", has: [/\b(name|employee)\b/, /\b(designation|department|emp(loyee)? ?(id|code|no)|date of joining)\b/] },
  { name: "Stock list", has: [/\b(sku|stock|reorder|in stock|warehouse)\b/, /\b(item|product|qty|quantity|name)\b/] },
  { name: "Orders", has: [/\border ?(id|no|number|date)\b/] },
  { name: "Price list", has: [/\b(item|product|particulars|description|model)\b/, /\b(mrp|price|rate)\b/] },
  { name: "Expenses", has: [/\bdate\b/, /\b(amount|spent|cost)\b/, /\b(category|expense|paid (to|by)|payee|description)\b/] },
  { name: "Task list", has: [/\b(task|to-?do|action item)\b/, /\b(status|due|owner|assigned|priority|deadline)\b/] },
  { name: "Contact list", has: [/\bname\b/, /\b(phone|mobile|contact|whatsapp)\b/] },
  { name: "Email list", has: [/\bname\b/, /\be-?mail\b/] },
];
