import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ThreeDStage } from '../../components/explorer/ThreeDStage';
import heartData from '../../data/organs/heart.json';
import brainData from '../../data/organs/brain.json';
import lungsData from '../../data/organs/lungs.json';
import liverData from '../../data/organs/liver.json';
import kidneysData from '../../data/organs/kidneys.json';
import eyeData from '../../data/organs/eye.json';
import intestineData from '../../data/organs/intestine.json';
import pancreasData from '../../data/organs/pancreas.json';
import skinData from '../../data/organs/skin.json';
import {
  FlaskConical,
  HeartPulse,
  Droplets,
  Apple,
  Stethoscope,
  Box,
  ArrowUpRight,
  AlertTriangle,
  CheckCircle2,
  XCircle
} from 'lucide-react';

const PLAYGROUND_SPECIMENS = [
  { id: 'heart', label: 'Heart', data: heartData },
  { id: 'lungs', label: 'Lungs', data: lungsData },
  { id: 'brain', label: 'Brain', data: brainData },
  { id: 'liver', label: 'Liver', data: liverData },
  { id: 'kidneys', label: 'Kidneys', data: kidneysData },
  { id: 'eye', label: 'Eye', data: eyeData },
  { id: 'intestine', label: 'Intestine', data: intestineData },
  { id: 'pancreas', label: 'Pancreas', data: pancreasData },
  { id: 'skin', label: 'Skin', data: skinData }
];

const CLINICAL_CASES = [
  {
    id: 'htn',
    title: 'Hypertensive Urgency',
    tag: 'Cardiovascular • Synthetic Case',
    patient: 'Synthetic Patient A (58 y/o, Medical Ward)',
    complaints: 'Severe occipital headache, mild dizziness, blurred vision for 3 hours.',
    vitals: { bp: '188/112 mmHg', hr: '96 bpm', rr: '20 /min', spo2: '97%', temp: '36.8°C' },
    question: 'What is the priority initial nursing action after obtaining these vitals?',
    options: [
      'Recheck BP in both arms, assess neurological status, and notify the physician immediately',
      'Ambulate the patient to the corridor to relieve anxiety',
      'Administer an unprescribed double dose of oral antihypertensive',
      'Discharge the patient with routine follow-up next month'
    ],
    correctIndex: 0,
    rationale: 'BP ≥ 180/120 mmHg with symptoms requires immediate verification in both arms, neurological/end-organ assessment, and prompt physician notification for controlled reduction.',
    sbar: {
      S: '58 y/o patient with BP 188/112 mmHg, occipital headache, and blurred vision.',
      B: 'History of poorly controlled essential hypertension; missed morning medications.',
      A: 'Possible hypertensive urgency/emergency; neuro checks initiated, no focal deficit yet.',
      R: 'Request immediate bedside evaluation and antihypertensive order.'
    }
  },
  {
    id: 'dka',
    title: 'Diabetic Ketoacidosis (DKA)',
    tag: 'Endocrine / Biochemistry • Synthetic Case',
    patient: 'Synthetic Patient B (22 y/o, Emergency Triage)',
    complaints: 'Polyuria, polydipsia, nausea, abdominal pain, deep rapid breathing.',
    vitals: { bp: '98/62 mmHg', hr: '122 bpm', rr: '30 /min (Kussmaul)', spo2: '98%', glucose: '420 mg/dL' },
    question: 'Which laboratory/clinical priority comes FIRST in initial DKA stabilization?',
    options: [
      'Initiate isotonic IV fluid resuscitation (0.9% NaCl) as ordered and monitor potassium',
      'Administer oral glucose tablets immediately',
      'Restrict all IV fluids to prevent cerebral edema',
      'Wait 6 hours before checking serum electrolytes'
    ],
    correctIndex: 0,
    rationale: 'Isotonic fluid resuscitation restores intravascular volume and renal perfusion first, followed by regular insulin infusion once potassium levels are verified.',
    sbar: {
      S: '22 y/o T1DM patient with glucose 420 mg/dL, Kussmaul respirations, and tachycardia.',
      B: 'Stopped insulin 2 days ago during viral gastroenteritis.',
      A: 'Classic presentation of DKA with hypovolemia and metabolic acidosis.',
      R: 'Start 0.9% NaCl bolus per protocol, draw ABG/electrolytes, and prepare insulin infusion.'
    }
  },
  {
    id: 'anemia',
    title: 'Iron-Deficiency Anemia',
    tag: 'Nutrition / Hematology • Synthetic Case',
    patient: 'Synthetic Patient C (26 y/o, Outpatient Clinic)',
    complaints: 'Progressive fatigue, exertional dyspnea, pallor, brittle nails.',
    vitals: { bp: '110/70 mmHg', hr: '102 bpm', rr: '18 /min', hb: '8.2 g/dL', mcv: '70 fL' },
    question: 'Which dietary instruction best enhances oral iron supplement absorption?',
    options: [
      'Take iron with vitamin C-rich citrus juice and avoid tea/coffee within 1–2 hours',
      'Take iron exclusively with a large glass of milk and antacids',
      'Stop iron immediately if stools turn dark green or black',
      'Take iron only once per month'
    ],
    correctIndex: 0,
    rationale: 'Ascorbic acid (Vitamin C) reduces ferric iron to the absorbable ferrous state, whereas tannins in tea/coffee and calcium in milk inhibit non-heme iron absorption.',
    sbar: {
      S: '26 y/o female with microcytic anemia (Hb 8.2 g/dL, MCV 70 fL) and fatigue.',
      B: 'Reports heavy menstrual bleeding and low dietary iron intake.',
      A: 'Hemodynamically stable with mild compensatory tachycardia (HR 102 bpm).',
      R: 'Counsel on oral ferrous sulfate with Vitamin C and schedule 4-week Hb recheck.'
    }
  },
  {
    id: 'dehydration',
    title: 'Acute Hypovolemic Dehydration',
    tag: 'Fluid & Electrolytes • Synthetic Case',
    patient: 'Synthetic Patient D (70 y/o, Geriatric Unit)',
    complaints: '2 days of acute watery diarrhea, dry mouth, oliguria, orthostatic lightheadedness.',
    vitals: { bp: '88/56 mmHg', hr: '118 bpm', rr: '22 /min', spo2: '96%', temp: '37.4°C' },
    question: 'Which nursing assessment finding is the most reliable indicator of acute fluid volume deficit?',
    options: [
      'Decreased urine output (< 30 mL/hr), orthostatic hypotension, and acute weight loss',
      'Bounding pulse and distended neck veins',
      'Bilateral lower-extremity pitting edema',
      'Crackles heard throughout both lung bases'
    ],
    correctIndex: 0,
    rationale: 'Oliguria (< 30 mL/hr), tachycardia, orthostatic hypotension, and acute weight loss reflect intravascular volume depletion.',
    sbar: {
      S: '70 y/o patient with BP 88/56 mmHg, HR 118 bpm, and minimal urine output.',
      B: '48-hour history of acute diarrhea with poor oral intake.',
      A: 'Signs of hypovolemic dehydration; fall risk elevated due to orthostasis.',
      R: 'Initiate IV fluid order, strict I&O charting, and implement fall-prevention precautions.'
    }
  }
];

export const VirtualLabPage = () => {
  const [activeTab, setActiveTab] = useState('3d'); // '3d' | 'labs' | 'cases'
  const [selectedOrganId, setSelectedOrganId] = useState('heart');
  const [activePartId, setActivePartId] = useState(null);
  const [hoveredPartId, setHoveredPartId] = useState(null);

  // Physiology Simulator
  const [hr, setHr] = useState(76);
  const [sbp, setSbp] = useState(120);
  const [dbp, setDbp] = useState(80);
  const [rr, setRr] = useState(16);

  // Biochemistry ABG & Glucose Simulator
  const [ph, setPh] = useState(7.4);
  const [paco2, setPaco2] = useState(40);
  const [hco3, setHco3] = useState(24);
  const [glucose, setGlucose] = useState(95);

  // Nutrition BMI Simulator
  const [weightKg, setWeightKg] = useState(62);
  const [heightCm, setHeightCm] = useState(165);
  const [activityFactor, setActivityFactor] = useState(1.375);

  // Clinical Case Simulator
  const [selectedCaseId, setSelectedCaseId] = useState(CLINICAL_CASES[0].id);
  const [selectedAnswer, setSelectedAnswer] = useState(null);

  const mapValue = Math.round(dbp + (sbp - dbp) / 3);
  const hrLabel = hr < 60 ? 'Bradycardia' : hr > 100 ? 'Tachycardia' : 'Normal Sinus';
  const bpLabel = sbp >= 140 || dbp >= 90 ? 'Hypertensive Range' : sbp < 90 || dbp < 60 ? 'Hypotensive Range' : 'Normotensive';
  const rrLabel = rr < 12 ? 'Bradypnea' : rr > 20 ? 'Tachypnea' : 'Eupnea (Normal)';

  const interpretAbg = () => {
    if (ph >= 7.35 && ph <= 7.45) return 'Normal Acid-Base Balance (or Fully Compensated)';
    if (ph < 7.35) {
      if (paco2 > 45) return 'Respiratory Acidosis';
      if (hco3 < 22) return 'Metabolic Acidosis';
      return 'Mixed Acidemia';
    }
    if (paco2 < 35) return 'Respiratory Alkalosis';
    if (hco3 > 26) return 'Metabolic Alkalosis';
    return 'Mixed Alkalemia';
  };

  const glucoseLabel =
    glucose < 70
      ? 'Hypoglycemia (< 70 mg/dL)'
      : glucose <= 99
        ? 'Normal Fasting (70–99 mg/dL)'
        : glucose <= 125
          ? 'Impaired Fasting Glucose (100–125 mg/dL)'
          : 'Diabetes Range (≥ 126 mg/dL)';

  const heightM = Math.max(0.5, heightCm / 100);
  const bmi = Number((weightKg / (heightM * heightM)).toFixed(1));
  const bmiCategory =
    bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal Weight' : bmi < 30 ? 'Overweight' : 'Obese';
  const estimatedKcal = Math.round(weightKg * 24 * activityFactor);

  const currentCase = CLINICAL_CASES.find((c) => c.id === selectedCaseId) || CLINICAL_CASES[0];

  return (
    <div className="min-h-screen bg-[#F5F3ED] text-[#202522] pb-16 font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-[#E2DFD7] text-[#12352E] text-xs font-bold mb-2">
              <FlaskConical className="w-4 h-4 text-[#8E7C52]" />
              <span>GyaanLab MedPulse &bull; Clinical Simulation Studio</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#12352E] tracking-tight">
              Clinical Simulation Studio &amp; Case Simulator
            </h1>
            <p className="text-sm text-[#525854] mt-1">
              Interactive Physiology, Biochemistry, Nutrition, 3D Anatomy, and Synthetic Patient Decision Checkpoints.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('3d')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === '3d'
                  ? 'bg-[#12352E] text-white'
                  : 'bg-white border border-[#E2DFD7] text-[#12352E]'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>3D Playground</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('labs')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'labs'
                  ? 'bg-[#12352E] text-white'
                  : 'bg-white border border-[#E2DFD7] text-[#12352E]'
              }`}
            >
              Clinical Simulation Labs
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('cases')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'cases'
                  ? 'bg-[#12352E] text-white'
                  : 'bg-white border border-[#E2DFD7] text-[#12352E]'
              }`}
            >
              Clinical Case Simulator
            </button>
            <Link
              to="/explorer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#159A91] hover:bg-[#123B50] text-white text-xs font-bold transition-colors"
            >
              <Box className="w-4 h-4" />
              Full 3D Explorer
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Educational Disclaimer */}
        <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-xs">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            <strong>Educational Simulation Only:</strong> All laboratory models and synthetic patient scenarios are for nursing education and are not a substitute for supervised clinical or laboratory training.
          </span>
        </div>

        {activeTab === '3d' ? (
          <div className="bg-white rounded-2xl border border-[#DCE8EE] shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[#DCE8EE] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {PLAYGROUND_SPECIMENS.map((org) => (
                  <button
                    key={org.id}
                    type="button"
                    onClick={() => {
                      setSelectedOrganId(org.id);
                      setActivePartId(null);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      selectedOrganId === org.id
                        ? 'bg-[#159A91] text-white'
                        : 'bg-white border border-[#DCE8EE] text-[#123B50] hover:border-[#159A91]'
                    }`}
                  >
                    {org.label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-semibold text-[#607D8B]">
                Drag to rotate &bull; Scroll/buttons to zoom &bull; Click anatomical pins
              </span>
            </div>
            <div className="h-[520px] w-full relative">
              <ThreeDStage
                specimen={(PLAYGROUND_SPECIMENS.find((o) => o.id === selectedOrganId) || PLAYGROUND_SPECIMENS[0]).data}
                activePartId={activePartId}
                onSelectPart={setActivePartId}
                hoveredPartId={hoveredPartId}
                onHoverPart={setHoveredPartId}
                onOpenCompare={() => {}}
              />
            </div>
          </div>
        ) : activeTab === 'labs' ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Physiology Lab */}
            <div className="bg-white rounded-2xl p-5 border border-[#DCE8EE] shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <HeartPulse className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#123B50]">Physiology Vitals Lab</h2>
                  <p className="text-[11px] text-[#607D8B]">Hemodynamics &amp; MAP Calculator</p>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <span>Heart Rate</span>
                    <span>{hr} bpm ({hrLabel})</span>
                  </div>
                  <input type="range" min="40" max="160" value={hr} onChange={(e) => setHr(Number(e.target.value))} className="w-full accent-[#159A91]" />
                </div>
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <span>Systolic BP</span>
                    <span>{sbp} mmHg</span>
                  </div>
                  <input type="range" min="70" max="200" value={sbp} onChange={(e) => setSbp(Number(e.target.value))} className="w-full accent-[#159A91]" />
                </div>
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <span>Diastolic BP</span>
                    <span>{dbp} mmHg</span>
                  </div>
                  <input type="range" min="40" max="120" value={dbp} onChange={(e) => setDbp(Number(e.target.value))} className="w-full accent-[#159A91]" />
                </div>
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <span>Respiratory Rate</span>
                    <span>{rr} /min ({rrLabel})</span>
                  </div>
                  <input type="range" min="8" max="36" value={rr} onChange={(e) => setRr(Number(e.target.value))} className="w-full accent-[#159A91]" />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F8FBFD] border border-[#DCE8EE] text-xs space-y-1">
                <div className="font-extrabold text-[#123B50]">
                  Mean Arterial Pressure (MAP): {mapValue} mmHg
                </div>
                <div className="text-[#607D8B]">
                  Status: <span className="font-bold text-[#123B50]">{bpLabel}</span> &bull; Target perfusion MAP ≥ 65 mmHg
                </div>
              </div>
            </div>

            {/* Biochemistry Lab */}
            <div className="bg-white rounded-2xl p-5 border border-[#DCE8EE] shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                  <Droplets className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#123B50]">Biochemistry ABG &amp; Glucose</h2>
                  <p className="text-[11px] text-[#607D8B]">Acid-Base &amp; Glycemic Interpreter</p>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <span>Arterial pH</span>
                    <span>{ph.toFixed(2)}</span>
                  </div>
                  <input type="range" min="7.00" max="7.65" step="0.01" value={ph} onChange={(e) => setPh(Number(e.target.value))} className="w-full accent-[#159A91]" />
                </div>
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <span>PaCO2 (mmHg)</span>
                    <span>{paco2} mmHg</span>
                  </div>
                  <input type="range" min="20" max="70" value={paco2} onChange={(e) => setPaco2(Number(e.target.value))} className="w-full accent-[#159A91]" />
                </div>
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <span>HCO3- (mEq/L)</span>
                    <span>{hco3} mEq/L</span>
                  </div>
                  <input type="range" min="10" max="40" value={hco3} onChange={(e) => setHco3(Number(e.target.value))} className="w-full accent-[#159A91]" />
                </div>
                <div>
                  <div className="flex justify-between font-bold mb-1">
                    <span>Fasting Glucose</span>
                    <span>{glucose} mg/dL</span>
                  </div>
                  <input type="range" min="45" max="350" value={glucose} onChange={(e) => setGlucose(Number(e.target.value))} className="w-full accent-[#159A91]" />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F8FBFD] border border-[#DCE8EE] text-xs space-y-1">
                <div className="font-extrabold text-[#123B50]">ABG: {interpretAbg()}</div>
                <div className="text-[#607D8B]">Glucose: <span className="font-bold text-[#123B50]">{glucoseLabel}</span></div>
              </div>
            </div>

            {/* Nutrition Lab */}
            <div className="bg-white rounded-2xl p-5 border border-[#DCE8EE] shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Apple className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#123B50]">Nutrition &amp; BMI Lab</h2>
                  <p className="text-[11px] text-[#607D8B]">Anthropometry &amp; Caloric Planning</p>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold mb-1">Weight (kg)</label>
                  <input type="number" min="25" max="200" value={weightKg} onChange={(e) => setWeightKg(Number(e.target.value) || 25)} className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F8FBFD]" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Height (cm)</label>
                  <input type="number" min="100" max="220" value={heightCm} onChange={(e) => setHeightCm(Number(e.target.value) || 100)} className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F8FBFD]" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Activity Level</label>
                  <select value={activityFactor} onChange={(e) => setActivityFactor(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-[#DCE8EE] bg-[#F8FBFD] font-semibold">
                    <option value={1.2}>Sedentary (1.2x)</option>
                    <option value={1.375}>Lightly Active (1.375x)</option>
                    <option value={1.55}>Moderately Active (1.55x)</option>
                    <option value={1.725}>High Activity (1.725x)</option>
                  </select>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F8FBFD] border border-[#DCE8EE] text-xs space-y-1">
                <div className="font-extrabold text-[#123B50]">
                  BMI: {bmi} kg/m&sup2; ({bmiCategory})
                </div>
                <div className="text-[#607D8B]">
                  Estimated Daily Energy: <span className="font-bold text-[#123B50]">{estimatedKcal} kcal/day</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Case Selector */}
            <div className="lg:col-span-4 space-y-3">
              {CLINICAL_CASES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCaseId(c.id);
                    setSelectedAnswer(null);
                  }}
                  className={`w-full text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                    c.id === currentCase.id
                      ? 'bg-[#123B50] text-white border-[#123B50] shadow-md'
                      : 'bg-white text-[#123B50] border-[#DCE8EE] hover:border-[#159A91]'
                  }`}
                >
                  <div className={`text-[10px] font-bold uppercase ${c.id === currentCase.id ? 'text-[#20B8AE]' : 'text-[#159A91]'}`}>
                    {c.tag}
                  </div>
                  <div className="text-sm font-extrabold mt-1">{c.title}</div>
                  <div className={`text-xs mt-1 ${c.id === currentCase.id ? 'text-white/80' : 'text-[#607D8B]'}`}>
                    {c.patient}
                  </div>
                </button>
              ))}
            </div>

            {/* Active Clinical Case */}
            <div className="lg:col-span-8 bg-white rounded-2xl p-6 border border-[#DCE8EE] shadow-sm space-y-5">
              <div className="flex items-center gap-2">
                <Stethoscope className="w-5 h-5 text-[#159A91]" />
                <div>
                  <h2 className="text-lg font-black text-[#123B50]">{currentCase.title}</h2>
                  <p className="text-xs text-[#607D8B]">{currentCase.patient}</p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F8FBFD] border border-[#DCE8EE] space-y-2 text-xs">
                <div><span className="font-bold text-[#123B50]">Presenting Complaints:</span> {currentCase.complaints}</div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {Object.entries(currentCase.vitals).map(([k, v]) => (
                    <span key={k} className="px-2.5 py-1 rounded-lg bg-white border border-[#DCE8EE] font-bold text-[#123B50]">
                      {k.toUpperCase()}: {v}
                    </span>
                  ))}
                </div>
              </div>

              {/* Decision Checkpoint */}
              <div className="space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#159A91]">
                  Nursing Decision Checkpoint
                </div>
                <p className="text-sm font-bold text-[#123B50]">{currentCase.question}</p>

                <div className="space-y-2">
                  {currentCase.options.map((opt, idx) => {
                    const isPicked = selectedAnswer === idx;
                    const isCorrect = idx === currentCase.correctIndex;
                    let cls = 'bg-[#F8FBFD] border-[#DCE8EE] text-[#263746] hover:border-[#159A91]';
                    if (selectedAnswer !== null) {
                      if (isCorrect) cls = 'bg-emerald-50 border-emerald-400 text-emerald-900 font-bold';
                      else if (isPicked) cls = 'bg-rose-50 border-rose-400 text-rose-900';
                    }
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedAnswer(idx)}
                        className={`w-full text-left px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${cls}`}
                      >
                        <span>{String.fromCharCode(65 + idx)}. {opt}</span>
                        {selectedAnswer !== null && isCorrect && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                        {selectedAnswer !== null && isPicked && !isCorrect && <XCircle className="w-4 h-4 text-rose-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {selectedAnswer !== null && (
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-950">
                    <strong>Faculty Rationale:</strong> {currentCase.rationale}
                  </div>
                )}
              </div>

              {/* SBAR Summary */}
              <div className="pt-3 border-t border-[#DCE8EE] space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#123B50]">
                  SBAR Communication Summary
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {Object.entries(currentCase.sbar).map(([key, val]) => (
                    <div key={key} className="p-3 rounded-xl bg-[#F8FBFD] border border-[#DCE8EE]">
                      <span className="font-black text-[#159A91]">{key}: </span>
                      <span>{val}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default VirtualLabPage;
