"use client";

import React from "react";

export interface SsvmOfficialAdmissionFormProps {
  applicantName?: string;
  sessionInput?: string;
  issuedSerial?: string | null;
  viewerType?: "NEW" | "READMISSION" | "TRANSFER";
  currentFee?: number;
}

function TickBox({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 mr-3">
      <span className="inline-block w-5 h-5 bg-white border border-gray-700 align-middle" />
      <span className="text-[11px] font-medium text-gray-900">{label}</span>
    </span>
  );
}

function InlineTickIcon() {
  return (
    <span className="inline-flex items-center justify-center w-3.5 h-3.5 border border-gray-800 bg-white text-[9px] font-bold leading-none mx-0.5">
      ✓
    </span>
  );
}

function FieldBox({ value = "", className = "" }: { value?: string; className?: string }) {
  return (
    <div
      className={`bg-white/95 border border-amber-200/70 min-h-[24px] px-2 py-0.5 text-[11px] font-semibold text-gray-900 flex items-center ${className}`}
    >
      {value}
    </div>
  );
}

export function SsvmOfficialAdmissionForm({
  applicantName = "",
  sessionInput = "2026-2027",
  issuedSerial = null,
  viewerType = "NEW",
  currentFee = 200,
}: SsvmOfficialAdmissionFormProps) {
  return (
    <div className="space-y-8 print:space-y-0">
      {/* ═══════════════════════ PAGE 1 ═══════════════════════ */}
      <div
        className="w-full max-w-[820px] mx-auto shadow-lg border border-amber-300 text-gray-900 font-sans text-[11px] leading-snug print:shadow-none print:border-0 print:break-after-page"
        style={{ backgroundColor: "#F4E6CE" }}
      >
        {/* Top Institutional Header */}
        <div className="px-6 pt-5 pb-3">
          <div className="flex items-start justify-between gap-3">
            {/* Left Crest */}
            <div className="w-16 h-16 shrink-0 rounded-full border-2 border-[#9E1F20] bg-amber-100 flex flex-col items-center justify-center text-center p-1">
              <span className="text-[8px] font-extrabold text-[#9E1F20] leading-tight">SSVM</span>
              <span className="text-[7px] font-bold text-gray-800 leading-tight">ଶିଶୁ ମନ୍ଦିର</span>
              <span className="text-[7px] text-[#9E1F20] font-semibold">1987</span>
            </div>

            {/* Center Bilingual Title */}
            <div className="flex-1 text-center">
              <h1 className="text-[20px] font-black text-[#B31B1B] tracking-tight leading-tight">
                ସରସ୍ୱତୀ ଶିଶୁ ବିଦ୍ୟା ମନ୍ଦିର ,{" "}
                <span className="text-[13px] font-bold text-gray-900">କଲେଜ ଛକ, କଟକ-୭୫୩ ୦୦୩</span>
              </h1>
              <p className="text-[10px] font-semibold text-[#1B6A2F] mt-0.5">
                (ବିଦ୍ୟାଭାରତୀ, ଶିକ୍ଷା ବିକାଶ ସମିତି, ଓଡ଼ିଶା ସହିତ ସଂଲଗ୍ନ ଓ ଓଡ଼ିଶା ସରକାରଙ୍କ ଦ୍ୱାରା ସ୍ୱୀକୃତିପ୍ରାପ୍ତ)
              </p>
              <p className="text-[9.5px] font-semibold text-[#B31B1B]">
                (ଭାରତୀୟ ସଂସ୍କୃତି ଓ ପରମ୍ପରା ଉପରେ ଆଧାରିତ ବିଦ୍ୟାଳୟ)
              </p>

              <h2 className="text-[14px] font-black text-[#B31B1B] tracking-wide mt-1">
                SARASWATI SHISHU VIDYA MANDIR,{" "}
                <span className="text-[11px] font-bold text-gray-900">College Square, Kataka-753 003</span>
              </h2>
              <p className="text-[9.5px] italic text-[#1B6A2F] font-semibold">
                (Affiliated to Vidya Bharati, Shiksha Vikash Samiti, Odisha and Recognised by Govt. of Odisha)
              </p>
              <p className="text-[9.5px] italic text-[#B31B1B] font-semibold">
                (A School based on Bharatiya Culture and Tradition)
              </p>
            </div>

            {/* Right Vidya Bharati Emblem */}
            <div className="w-16 h-16 shrink-0 rounded-full border-2 border-[#C86D14] bg-amber-50 flex flex-col items-center justify-center text-center p-1">
              <span className="text-[7px] font-bold text-[#9E1F20] leading-tight">ସା ବିଦ୍ୟା</span>
              <span className="text-[13px] leading-none my-0.5">🪔</span>
              <span className="text-[7px] font-bold text-[#9E1F20] leading-tight">विद्या भारती</span>
            </div>
          </div>

          {/* Form No, Contact Row & Regd No */}
          <div className="mt-2.5 flex items-center justify-between gap-2 text-[10px] font-bold text-gray-900">
            <div className="flex items-center gap-1.5">
              <span>Form No.:</span>
              <FieldBox value={issuedSerial || ""} className="w-28 h-6" />
            </div>
            <div className="text-center text-[10px] font-semibold text-gray-800 leading-tight">
              <div>☎ : 0671-3582999, ✆ : 9439922547, ✉ : ssvmcs87@gmail.com</div>
              <div>🌐 : www.ssvmcuttack.com</div>
            </div>
            <div className="text-right font-bold">Regd No.: 14853/13 (1997-98)</div>
          </div>
        </div>

        {/* ADMISSION FORM Banner */}
        <div className="bg-[#9E1F20] text-white text-center py-1 font-extrabold text-[15px] tracking-wider uppercase">
          {viewerType === "NEW"
            ? "ADMISSION FORM"
            : viewerType === "READMISSION"
            ? "RE-ADMISSION FORM"
            : "TRANSFER ADMISSION FORM"}
        </div>

        <div className="px-6 py-4 space-y-2.5">
          {/* Top Crest + FOR OFFICE USE + Photo Box */}
          <div className="grid grid-cols-12 gap-3 items-start">
            <div className="col-span-3 flex flex-col items-center justify-center pt-3">
              <div className="w-24 h-24 rounded-full border-2 border-[#B31B1B] bg-amber-100/80 flex flex-col items-center justify-center text-center p-2">
                <span className="text-[8px] font-extrabold text-[#B31B1B]">ସରସ୍ୱତୀ ଶିଶୁ ବିଦ୍ୟା ମନ୍ଦିର</span>
                <span className="text-[16px] my-0.5">🪷</span>
                <span className="text-[7px] font-bold text-blue-900">କଲେଜ ଛକ, କଟକ</span>
                <span className="text-[7px] font-bold text-[#B31B1B]">ସ୍ଥାପିତ ୧୯୮୭</span>
              </div>
            </div>

            <div className="col-span-6 border border-[#9E1F20]">
              <div className="bg-[#9E1F20] text-white font-bold text-[11px] px-2.5 py-0.5 uppercase">
                FOR OFFICE USE
              </div>
              <div className="p-2 space-y-1.5" style={{ backgroundColor: "#F6D5A9" }}>
                <div className="grid grid-cols-12 items-center gap-1">
                  <span className="col-span-4 font-bold">Academic Year :</span>
                  <div className="col-span-8">
                    <FieldBox value={sessionInput} />
                  </div>
                </div>
                <div className="grid grid-cols-12 items-center gap-1">
                  <span className="col-span-4 font-bold">Admission No. :</span>
                  <div className="col-span-8">
                    <FieldBox />
                  </div>
                </div>
                <div className="grid grid-cols-12 items-center gap-1">
                  <span className="col-span-4 font-bold">Recipt No. :</span>
                  <div className="col-span-8">
                    <FieldBox value={currentFee ? `Fee ₹${currentFee}` : ""} />
                  </div>
                </div>
                <div className="grid grid-cols-12 items-center gap-1">
                  <span className="col-span-4 font-bold">Date :</span>
                  <div className="col-span-8">
                    <FieldBox />
                  </div>
                </div>
              </div>
            </div>

            <div className="col-span-3 flex justify-end">
              <div className="w-32 h-36 bg-white border-2 border-gray-900 flex flex-col items-center justify-center text-center p-2 text-[10.5px] font-medium text-gray-800">
                <span>Paste</span>
                <span>Passport Size</span>
                <span>Photograph here</span>
              </div>
            </div>
          </div>

          {/* CAPITAL LETTERS divider */}
          <div className="flex items-center gap-2 py-0.5">
            <div className="flex-1 h-2.5 bg-[#9E1F20]" />
            <span className="font-black text-[11px] tracking-wide uppercase">
              FILL THE FORM IN CAPITAL LETTERS ONLY
            </span>
            <div className="flex-1 h-2.5 bg-[#9E1F20]" />
          </div>

          {/* Item 1 */}
          <div className="space-y-1">
            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-4 font-medium">1. &nbsp; Name of the applicant (in English)</span>
              <div className="col-span-8">
                <FieldBox value={applicantName.toUpperCase()} />
              </div>
            </div>
            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-4 pl-5 font-medium">ଶିଶୁର ନାମ (ଓଡ଼ିଆରେ)</span>
              <div className="col-span-8">
                <FieldBox />
              </div>
            </div>
          </div>

          {/* Item 2 */}
          <div className="grid grid-cols-12 items-center gap-2">
            <span className="col-span-4 font-medium">2. &nbsp; Applied for Class ଶ୍ରେଣୀ:</span>
            <div className="col-span-8">
              <FieldBox />
            </div>
          </div>

          {/* Item 3 */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center">
              <span className="font-medium mr-2">
                3. &nbsp; Caste (Put <InlineTickIcon /> Tick Mark):
              </span>
              <TickBox label="S.C" />
              <TickBox label="S.T." />
              <TickBox label="S.E.B.C.(OBC)" />
              <TickBox label="G.C." />
            </div>
            <div className="flex items-center gap-1.5 flex-1 min-w-[160px]">
              <span className="font-medium whitespace-nowrap">Sub-Caste:</span>
              <FieldBox className="flex-1" />
            </div>
          </div>

          {/* Item 4 & 5 */}
          <div className="grid grid-cols-12 items-center gap-2">
            <div className="col-span-7 flex items-center">
              <span className="font-medium mr-2">
                4. &nbsp; Sex (Put <InlineTickIcon /> Tick Mark):
              </span>
              <TickBox label="Male" />
              <TickBox label="Female" />
            </div>
            <div className="col-span-5 flex items-center gap-2">
              <span className="font-medium whitespace-nowrap">5. Blood Group:</span>
              <FieldBox className="flex-1" />
            </div>
          </div>

          {/* Item 6 */}
          <div className="grid grid-cols-12 items-center gap-2">
            <div className="col-span-7 flex items-center gap-2">
              <span className="font-medium leading-tight">
                6. &nbsp; Date of Birth (in figure)
                <br />
                <span className="pl-4">ଜନ୍ମ ତାରିଖ (ଅଙ୍କରେ):</span>
              </span>
              <div className="flex items-center">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div
                    key={i}
                    className={`w-6 h-6 bg-white border border-gray-700 ${
                      i === 1 || i === 3 ? "mr-1" : "-ml-px"
                    }`}
                  />
                ))}
              </div>
            </div>
            <div className="col-span-5 flex items-center gap-2">
              <span className="font-medium leading-tight whitespace-nowrap">
                In words:
                <br />
                (ଅକ୍ଷରରେ)
              </span>
              <FieldBox className="flex-1 h-8" />
            </div>
          </div>

          {/* Item 7 & 8 */}
          <div className="grid grid-cols-12 items-center gap-2">
            <span className="col-span-2 font-medium">7. &nbsp; Religion</span>
            <div className="col-span-4 flex items-center gap-1">
              <span>:</span>
              <FieldBox className="flex-1" />
            </div>
            <span className="col-span-2 font-medium pl-2">8. Nationality:</span>
            <div className="col-span-4">
              <FieldBox />
            </div>
          </div>

          {/* Item 9 & 10 */}
          <div className="grid grid-cols-12 items-center gap-2">
            <span className="col-span-2 font-medium">9. &nbsp; Aadhar No.</span>
            <div className="col-span-4 flex items-center gap-1">
              <span>:</span>
              <FieldBox className="flex-1" />
            </div>
            <span className="col-span-2 font-medium pl-2">10. Mother Tongue:</span>
            <div className="col-span-4">
              <FieldBox />
            </div>
          </div>

          {/* Item 11 */}
          <div className="grid grid-cols-12 items-center gap-2">
            <span className="col-span-2 font-medium">11. Bank A/C No.</span>
            <div className="col-span-4 flex items-center gap-1">
              <span>:</span>
              <FieldBox className="flex-1" />
            </div>
            <span className="col-span-2 font-medium pl-2">Bank IFSC Code:</span>
            <div className="col-span-4">
              <FieldBox />
            </div>
          </div>

          {/* Item 12 */}
          <div className="grid grid-cols-12 items-center gap-2">
            <span className="col-span-4 font-medium">12. Name of the School last attended:</span>
            <div className="col-span-8">
              <FieldBox />
            </div>
          </div>

          {/* Item 13 & 14 */}
          <div className="grid grid-cols-12 items-center gap-2">
            <span className="col-span-3 font-medium">13. Name of the Exam. passed:</span>
            <div className="col-span-3">
              <FieldBox />
            </div>
            <span className="col-span-3 font-medium pl-2">14. Percentage of marks obtained:</span>
            <div className="col-span-3">
              <FieldBox />
            </div>
          </div>

          {/* Item 15 */}
          <div className="flex items-center gap-2">
            <span className="font-medium">
              15. For Class VIII &amp; IX-Third Language (Put <InlineTickIcon /> Tick Mark):
            </span>
            <TickBox label="Sanskrit" />
            <TickBox label="Hindi" />
          </div>

          {/* Item 16: Permanent Address */}
          <div className="grid grid-cols-12 gap-2 items-start">
            <span className="col-span-3 font-medium pt-1">16. Permanent Address:</span>
            <div className="col-span-9 space-y-1.5">
              <div className="grid grid-cols-12 gap-2 items-center">
                <span className="col-span-1">At</span>
                <div className="col-span-5">
                  <FieldBox />
                </div>
                <span className="col-span-2 pl-2">P.O.</span>
                <div className="col-span-4">
                  <FieldBox />
                </div>
              </div>
              <div className="grid grid-cols-12 gap-2 items-center">
                <span className="col-span-1">P.S.</span>
                <div className="col-span-5">
                  <FieldBox />
                </div>
                <span className="col-span-2 pl-2">Dist.</span>
                <div className="col-span-4">
                  <FieldBox />
                </div>
              </div>
              <div className="grid grid-cols-12 gap-2 items-center">
                <span className="col-span-1">PIN</span>
                <div className="col-span-5">
                  <FieldBox />
                </div>
                <span className="col-span-2 pl-2">Ph./Mob.</span>
                <div className="col-span-4">
                  <FieldBox />
                </div>
              </div>
            </div>
          </div>

          {/* Item 17: Present Address */}
          <div className="grid grid-cols-12 gap-2 items-start">
            <span className="col-span-3 font-medium pt-1">17. Present Address:</span>
            <div className="col-span-9 space-y-1.5">
              <div className="grid grid-cols-12 gap-2 items-center">
                <span className="col-span-1">At</span>
                <div className="col-span-5">
                  <FieldBox />
                </div>
                <span className="col-span-2 pl-2">P.O.</span>
                <div className="col-span-4">
                  <FieldBox />
                </div>
              </div>
              <div className="grid grid-cols-12 gap-2 items-center">
                <span className="col-span-1">P.S.</span>
                <div className="col-span-5">
                  <FieldBox />
                </div>
                <span className="col-span-2 pl-2">Dist.</span>
                <div className="col-span-4">
                  <FieldBox />
                </div>
              </div>
              <div className="grid grid-cols-12 gap-2 items-center">
                <span className="col-span-1">PIN</span>
                <div className="col-span-5">
                  <FieldBox />
                </div>
                <span className="col-span-2 pl-2">Ph./Mob.</span>
                <div className="col-span-4">
                  <FieldBox />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ═══════════════════════ PAGE 2 ═══════════════════════ */}
      <div
        className="w-full max-w-[820px] mx-auto shadow-lg border border-amber-300 text-gray-900 font-sans text-[11px] leading-snug print:shadow-none print:border-0"
        style={{ backgroundColor: "#F4E6CE" }}
      >
        <div className="px-6 py-5 space-y-2.5">
          {/* Item 18 */}
          <div className="grid grid-cols-12 items-center gap-2">
            <span className="col-span-2 font-medium">18. PEN No.:</span>
            <div className="col-span-3">
              <FieldBox />
            </div>
            <span className="col-span-1 text-right font-medium">T.C. No.:</span>
            <div className="col-span-3">
              <FieldBox />
            </div>
            <span className="col-span-1 text-right font-medium">Date:</span>
            <div className="col-span-2">
              <FieldBox />
            </div>
          </div>

          {/* Item 19: Mother */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-3 font-medium">19. Mother&apos;s Name ମାତାଙ୍କ ନାମ:</span>
              <div className="col-span-9">
                <FieldBox />
              </div>
            </div>
            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-3 text-right pr-2">Qualification:</span>
              <div className="col-span-3">
                <FieldBox />
              </div>
              <span className="col-span-2 text-right pr-2">Occupation:</span>
              <div className="col-span-4">
                <FieldBox />
              </div>
            </div>
            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-3 text-right pr-2">Aadhar No.:</span>
              <div className="col-span-3">
                <FieldBox />
              </div>
              <span className="col-span-2 text-right pr-2">Mobile No.:</span>
              <div className="col-span-4">
                <FieldBox />
              </div>
            </div>
          </div>

          {/* Item 20: Father */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-3 font-medium">20. Father&apos;s Name ପିତାଙ୍କ ନାମ:</span>
              <div className="col-span-9">
                <FieldBox />
              </div>
            </div>
            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-3 text-right pr-2">Qualification:</span>
              <div className="col-span-3">
                <FieldBox />
              </div>
              <span className="col-span-2 text-right pr-2">Occupation:</span>
              <div className="col-span-4">
                <FieldBox />
              </div>
            </div>
            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-3 text-right pr-2">Aadhar No.:</span>
              <div className="col-span-3">
                <FieldBox />
              </div>
              <span className="col-span-2 text-right pr-2">Mobile No.:</span>
              <div className="col-span-4">
                <FieldBox />
              </div>
            </div>
            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-3 text-right pr-2">House Hold No.:</span>
              <div className="col-span-3">
                <FieldBox />
              </div>
              <span className="col-span-2 text-right pr-2">Habitation Code (Word No.):</span>
              <div className="col-span-4">
                <FieldBox />
              </div>
            </div>
            <div className="flex items-center gap-2 pl-6 pt-0.5 flex-wrap">
              <span className="font-medium mr-2">
                Whether belongs to (Put <InlineTickIcon /> Tick Mark):
              </span>
              <TickBox label="BPL" />
              <TickBox label="APL" />
              <TickBox label="Job Card" />
              <TickBox label="ANTODAY" />
            </div>
          </div>

          {/* Item 21 */}
          <div className="grid grid-cols-12 items-center gap-2">
            <div className="col-span-7 flex items-center">
              <span className="font-medium mr-2">
                21. Do you have Smart Phone (Put <InlineTickIcon /> Tick Mark):
              </span>
              <TickBox label="Yes" />
              <TickBox label="No" />
            </div>
            <div className="col-span-5 flex items-center gap-2">
              <span className="font-medium whitespace-nowrap">Ph. No.</span>
              <FieldBox className="flex-1" />
            </div>
          </div>

          {/* Item 22: Local Guardian */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-3 font-medium">22. Local Guardian Name:</span>
              <div className="col-span-9">
                <FieldBox />
              </div>
            </div>
            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-3 text-right pr-2">Relation with Pupil:</span>
              <div className="col-span-9">
                <FieldBox />
              </div>
            </div>
            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-3 text-right pr-2">Aadhar No.:</span>
              <div className="col-span-3">
                <FieldBox />
              </div>
              <span className="col-span-2 text-right pr-2">Mobile No.:</span>
              <div className="col-span-4">
                <FieldBox />
              </div>
            </div>
          </div>

          {/* Item 23: Siblings */}
          <div className="space-y-1.5">
            <div className="font-medium">
              23. Any Brother/Sister (Same Parents Only) Studying in this School:
            </div>
            {[0, 1].map((row) => (
              <div key={row} className="grid grid-cols-12 items-center gap-2 pl-6">
                <span className="col-span-1">Name:</span>
                <div className="col-span-7">
                  <FieldBox />
                </div>
                <span className="col-span-1 text-right">Class:</span>
                <div className="col-span-3">
                  <FieldBox />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Item 24: Encloser Check List */}
        <div className="bg-[#9E1F20] text-white font-bold text-[12px] px-6 py-1">
          24. &nbsp; Encloser Check List [Put <InlineTickIcon /> Tick Mark]
        </div>
        <div className="px-6 py-3 grid grid-cols-2 gap-6 text-[11px]">
          <div className="space-y-1.5">
            {[
              "Two Passport size Color Photo",
              "Photocopy of Birth Certificate",
              "Photocopy of Aadhar (Pupil)",
              "Photocopy of Aadhar (Father)",
              "Photocopy of Aadhar (Mother)",
              "Photocopy of Aadhar (Local Guardian)",
            ].map((item) => (
              <div key={item} className="flex items-center justify-end gap-3">
                <span className="font-medium">{item}</span>
                <span className="w-5 h-5 bg-white border border-gray-800 shrink-0" />
              </div>
            ))}
          </div>
          <div className="space-y-1.5 flex flex-col justify-between">
            <div className="space-y-1.5">
              {[
                "Photocopy of Blood Grouping Report (Pupil)",
                "Original TC/SLC",
                "Photocopy of Marksheet",
                "Photocopy of Caste Certificate (SC/ST)",
              ].map((item) => (
                <div key={item} className="flex items-center justify-end gap-3">
                  <span className="font-medium">{item}</span>
                  <span className="w-5 h-5 bg-white border border-gray-800 shrink-0" />
                </div>
              ))}
            </div>
            <div className="pt-2 flex justify-end">
              <div className="bg-[#D92323] text-white font-bold text-[11px] px-4 py-1.5 rounded-full text-center">
                All photo copies should be self attested by Father/Mother
              </div>
            </div>
          </div>
        </div>

        {/* DECLARATION */}
        <div className="bg-[#9E1F20] text-white font-extrabold text-[12px] text-center py-1 tracking-widest uppercase">
          DECLARATION
        </div>
        <div className="px-6 py-4 space-y-5 text-[11px]">
          <p className="text-gray-900 leading-relaxed">
            We declare that we have read the contents of the Prospectus and Supplementary Brochures and
            understood the contents fully. Having understood the information provided, we seek admission for
            our son/daughter/ward into school in our own interest and accord. We declare that the information
            furnished in this application form is correct to the best of our knowledge, information &amp; belief.
            We agree to abide by the policies, rules, by-laws and regulations of the school as amended from time
            to time. We understand that any misconduct, misbehavior or violation of rules and regulations by my
            son/daughter, he/she is liable to be dismissed from the school.
          </p>

          <div className="space-y-3 pt-1 font-medium">
            <div>Signature of Mother &nbsp; :</div>
            <div>Signature of Father &nbsp;&nbsp; :</div>
            <div>Signature of Guardian:</div>
          </div>

          <div className="pt-6 grid grid-cols-3 text-center font-bold text-[11.5px] text-gray-900">
            <div>Adhibeshan Pramukha</div>
            <div>Karyalaya Pramukha</div>
            <div>Pradhan Acharya</div>
          </div>
        </div>
      </div>
    </div>
  );
}
