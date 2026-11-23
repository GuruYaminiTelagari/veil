import type { CaseFile } from '../../../packages/engine/src/types.ts';

export const CASE_FILES: CaseFile[] = [
  {
    id: 'medical',
    title: 'Medical Lab Translator',
    category: 'Healthcare & Clinical Records',
    description: 'Translates dense hematology & metabolic laboratory findings into plain English with questions for your doctor.',
    cloudTaskPrompt: 'Explain these clinical lab findings in structured JSON format with fields needsAttention[{test,value,range,explanation}], normal[], questionsForDoctor[], and safetyNote stating this is not a diagnosis. Write questionsForDoctor in the first person ("Should I...", "What should I..."), explicitly mention the ordering physician by their exact token (e.g. PERSON_B or PHYSICIAN_A), and avoid diagnostic labels, phrasing out-of-range values as "above the reference range, discuss with your clinician". Reproduce placeholder tokens (PERSON_A, PERSON_B, DATE_1, ID_2, ORG_A) exactly and never replace them with generic words; do not comment on privacy.',
    defaultInput: `METROPOLITAN GENERAL HEALTH SYSTEM
CLINICAL LABORATORY SERVICES — CONFIDENTIAL PATIENT RECORD
================================================================================
PATIENT NAME: Eleanor Vance                 DOB: 04/18/1982
MRN: 9482-10492-X                           GENDER: Female
ATTENDING PHYSICIAN: Dr. Robert Sterling, MD    FACILITY: Metro Health North
COLLECTION DATE: 2026-10-14 07:45 AM        ORDER ID: ORD-2026-88192
PHONE: (555) 234-8901                       INSURANCE ID: BCBS-NY-90238102
================================================================================

COMPREHENSIVE METABOLIC & HEMATOLOGY PANEL:

Test Description            Observed Value    Reference Interval    Flag
--------------------------------------------------------------------------------
White Blood Cell (WBC)      6.8 x10^3/uL      4.0 - 11.0 x10^3/uL   NORMAL
Red Blood Cell (RBC)        4.42 x10^6/uL     4.00 - 5.20 x10^6/uL  NORMAL
Hemoglobin                  13.6 g/dL         12.0 - 16.0 g/dL      NORMAL
Platelets                   245 x10^3/uL      150 - 450 x10^3/uL    NORMAL
Fasting Blood Glucose       138 mg/dL         70 - 99 mg/dL         HIGH [!]
Hemoglobin A1c              6.8 %             < 5.7 %               ELEVATED [!]
Serum Creatinine            0.92 mg/dL        0.50 - 1.10 mg/dL     NORMAL
Estimated GFR (eGFR)        88 mL/min/1.73m2  > 60 mL/min/1.73m2    NORMAL
Total Cholesterol           224 mg/dL         < 200 mg/dL           BORDERLINE
LDL Cholesterol             142 mg/dL         < 100 mg/dL           HIGH [!]
HDL Cholesterol             52 mg/dL          > 50 mg/dL            NORMAL
Triglycerides               175 mg/dL         < 150 mg/dL           BORDERLINE

CLINICAL IMPRESSION:
Laboratory indicators show impaired fasting glycemic control and elevated LDL fractions.
Recommended consultation with primary physician Dr. Robert Sterling regarding dietary
adjustments or potential initiation of metformin therapy.
Direct laboratory inquiries: lab-results@metrohealth.example.com or secure portal.`
  },
  {
    id: 'contract',
    title: 'Contract Red Flags',
    category: 'Legal Agreements & Offers',
    description: 'Scans non-disclosure and consulting agreements to isolate toxic terms, indefinite non-competes, and uncapped liabilities.',
    cloudTaskPrompt: 'Analyze this consulting agreement against standard commercial norms. Flag high-risk clauses (such as unreasonable non-competes or uncapped liabilities) and generate an actionable checklist of counter-proposals. Reproduce placeholder tokens (PERSON_A, DATE_1, ID_2, ORG_A) exactly and never replace them with generic words; do not comment on privacy.',
    defaultInput: `CONSULTING SERVICES & INTELLECTUAL PROPERTY ASSIGNMENT AGREEMENT
================================================================================
This Agreement is entered into as of November 12, 2026, by and between:
COMPANY: Apex Dynamics Inc., a Delaware corporation ("Company"), having its principal office at 450 Lexington Ave, New York, NY 10017; and
CONSULTANT: Julian Mercer ("Consultant"), individual residing at 742 Evergreen Terrace, Seattle, WA 98101.
SSN / Tax ID: 412-89-2041 | Email: julian.mercer@innovate-cloud.io | Phone: (555) 782-9912.
================================================================================

1. ENGAGEMENT AND COMPENSATION:
Company hereby retains Consultant to perform architectural design services. Company agrees to pay Consultant a monthly fixed retainer of $18,500.00 USD, payable via ACH to Chase Account #492810291, Routing #021000021.

2. INTELLECTUAL PROPERTY ASSIGNMENT:
Consultant hereby assigns to Company all worldwide rights, title, and interest in and to any and all inventions, code, workflows, trade secrets, and proprietary documentation developed during the term of engagement.

3. RESTRICTIVE COVENANTS (NON-COMPETE):
During the term of this Agreement and for a period of thirty-six (36) months thereafter, Consultant shall not directly or indirectly engage in, perform services for, consult with, or own interest in any competing enterprise within North America, Europe, or the Asia-Pacific region.

4. INDEMNIFICATION AND UNLIMITED LIABILITY:
Consultant agrees to defend, indemnify, and hold harmless Company and its affiliates from and against any and all claims, damages, liabilities, losses, and legal fees arising out of any breach of representations, without monetary limitation or damage cap.

5. TERMINATION:
Company may terminate this Agreement without cause upon five (5) business days written notice to julian.mercer@innovate-cloud.io.

IN WITNESS WHEREOF, the parties execute this Agreement:
Apex Dynamics Inc. by: Victoria Sterling, Chief Legal Officer
Consultant: Julian Mercer`
  },
  {
    id: 'money',
    title: 'Money Letter',
    category: 'Finance, Banking & Taxes',
    description: 'Decodes aggressive collection demands and debt notices, auditing interest calculations and drafting a formal dispute.',
    cloudTaskPrompt: 'Audit this financial notice. Explain the legal obligations in plain terms, identify any questionable or disputed surcharges, and draft a formal, legally grounded letter disputing unauthorized fees. Reproduce placeholder tokens (PERSON_A, DATE_1, ID_2, ORG_A) exactly and never replace them with generic words; do not comment on privacy.',
    defaultInput: `MERIDIAN PACIFIC FINANCIAL GROUP
RECOVERY AND LOSS MITIGATION DIVISION
100 Financial Plaza, Suite 1400, Chicago, IL 60606
================================================================================
NOTICE OF DELINQUENT BALANCE & FINAL REMITTANCE DEMAND
DATE OF NOTICE: November 05, 2026
ACCOUNT NUMBER: 8841-0921-9920-1123
ACCOUNT HOLDER: Sophia Chen
SSN ON FILE: 582-11-9482
TELEPHONE: (555) 918-4420
EMAIL: sophia.chen@northwind-tech.org
================================================================================

Dear Sophia Chen,

Our records indicate that your Commercial Revolving Credit Facility (#8841-0921-9920-1123) is currently past due.

Summary of Obligations:
- Previous Outstanding Principal: $24,850.00
- Accrued Interest (18.4% APR): $382.40
- Disputed Administrative Audit Surcharge: $1,250.00
- Total Balance Due by November 28, 2026: $26,482.40

Failure to satisfy this amount within twenty-one (21) calendar days will result in the immediate revocation of credit facilities and referral to external legal counsel for civil collection remedies.

If you believe this calculation includes unauthorized surcharges or if you have previously initiated an ACH wire confirmation (Reference Wire #WIRE-2026-CH-9941), please respond immediately in writing to disputes@meridianpacific.example.com or contact Officer Marcus Thorne at (555) 880-1922.`
  },
  {
    id: 'reply',
    title: 'Reply Drafter',
    category: 'Executive Communications',
    description: 'Synthesizes sensitive internal email threads to compose diplomatically worded replies while shielding non-public disclosures.',
    cloudTaskPrompt: 'Draft an executive, tactful reply to this confidential email that acknowledges the proposed financial terms while protecting proprietary restructuring timelines from premature external visibility. Reproduce placeholder tokens (PERSON_A, DATE_1, ID_2, ORG_A) exactly and never replace them with generic words; do not comment on privacy.',
    defaultInput: `From: Elena Rostova <elena.rostova@horizonventures.example.com>
To: Devon Sterling <devon.sterling@horizonventures.example.com>, Marcus Vance <m.vance@horizonventures.example.com>
Date: Wed, Nov 18, 2026 at 6:42 PM
Subject: CONFIDENTIAL: Q4 CapEx Re-allocation and Board Reorganization Draft
Security Level: INTERNAL EXECUTIVE ONLY

Devon, Marcus,

Following our closed-door session with Chairman Arthur Vance, we need to finalize the draft response before Friday's investor presentation.

Key sensitive points to remember:
1. The secondary seed round will close at $4,500,000 USD, led by Meridian Capital rather than Cobalt Dynamics as originally announced.
2. We agreed to quietly phase out the Munich engineering division by Q1 2027 to conserve $850,000 in recurring burn. We cannot let this leak to the European press before statutory employee notifications on Dec 15.
3. Arthur wants Elena to oversee the consolidated AI deployment across all subsidiaries.
4. Wire instructions for the escrow retainer: Bank of America, Routing 026009593, Acct #99281048201 (Attention: Escrow Agent Sarah Jenkins, cell 555-401-9218).

Please review the attached terms and send me your approved wording for the investor deck. Keep this strictly on your secure local workstation.

Warmly,
Elena Rostova
Managing Partner | Horizon Ventures
Cell: (555) 302-8841 | elena.rostova@horizonventures.example.com`
  },
  {
    id: 'ask_anything',
    title: 'Ask anything',
    category: 'Free-form Document Q&A',
    description: 'Paste or upload any document and ask any question. Answers are drawn strictly from the document, with codenames preserved and secrets held locally.',
    cloudTaskPrompt: 'Answer the user question only from the provided text. Say "not in the document" if the answer isn\'t there. Reproduce placeholder tokens (PERSON_A, DATE_1, ID_2, ORG_A) exactly and never replace them with generic words; do not comment on privacy.',
    defaultQuestion: 'What is the budget allocated for FY2025 and who is the key vendor contact?',
    defaultInput: `ACME INNOVATIONS CORP — CONFIDENTIAL INTERNAL MEMORANDUM
================================================================================
DATE: October 14, 2026
FROM: Sarah Jenkins, VP of Engineering <sarah.jenkins@acme-innovations.example.com>
TO: David Zhao, Chief Executive Officer
SUBJECT: Operation Titan: FY2025 Architecture & Capital Deployment Plan
SECURITY CLASSIFICATION: STRICTLY CONFIDENTIAL // PROPRIETARY
================================================================================

1. EXECUTIVE SUMMARY & TIMELINE:
Project Operation Titan has passed preliminary architectural validation.
Target commercial rollout date is scheduled for March 15, 2027.
Initial milestone requires completing physical security clearance for primary facilities located at 1204 Innovation Way, Austin, TX 78701.

2. BUDGET ALLOCATION & BANKING ESCROW:
Total approved capital expenditure for FY2025 is $4,250,000 USD.
Funds are held in escrow at Silicon Valley Depository under Account #4892-1084-291, Routing #121000358.
Any disbursement exceeding $100,000 USD requires co-signature authorization from Chief Financial Officer Marcus Vance.

3. VENDOR & TECHNICAL CONTACTS:
Primary hardware acceleration vendor: Dr. Robert Sterling, MD (Senior Systems Architect at Metro Health Dynamics).
Direct contact: r.sterling@metrohealth.example.com | Emergency Phone: (555) 234-8901.
Secondary compute cluster lead: Elena Rostova (elena.rostova@horizonventures.example.com).

4. RESTRICTIONS:
All model weights, dataset partitions, and vendor negotiations must remain strictly on-device on corporate-issued hardware.`
  }
];
