import { useEffect, useMemo, useRef, useState } from "react";
import MindMap from "./MindMap";
import Sketchpad from "./Sketchpad";
import CalendarView from "./CalendarView";
import { db, type Note, type Task, type Reminder } from "./db";
import { backupToDrive, connectGoogleDrive } from "./drive";
import { BookOpen, Cloud, Mic, Moon, PenLine, Plus, Search, Sun, Trash2, Download, Menu, X, Timer, Globe, Play, Pause, RotateCcw, Lightbulb, RotateCcw as Restore, Clock, Pencil, Home, Settings2 } from "lucide-react";

type Page = "home" | "notes" | "ideas" | "voice" | "sketch" | "settings" | "trash";
const pages: {id: Page; label: string; icon: any}[] = [
  {id:"home",label:"Home",icon:Home},{id:"notes",label:"Notes",icon:BookOpen},{id:"ideas",label:"Mind maps",icon:Lightbulb},
  {id:"voice",label:"Transcribe",icon:Mic},{id:"sketch",label:"Sketchpad",icon:PenLine}
];
const allTimeZones: string[] = (() => { try { const values=(Intl as any).supportedValuesOf?.("timeZone"); return Array.isArray(values)&&values.length?values:["Africa/Cairo","Africa/Johannesburg","America/Anchorage","America/Argentina/Buenos_Aires","America/Chicago","America/Denver","America/Los_Angeles","America/Mexico_City","America/New_York","America/Phoenix","America/Sao_Paulo","America/Toronto","Asia/Bangkok","Asia/Dhaka","Asia/Dubai","Asia/Hong_Kong","Asia/Jakarta","Asia/Karachi","Asia/Kolkata","Asia/Riyadh","Asia/Seoul","Asia/Shanghai","Asia/Singapore","Asia/Tokyo","Australia/Adelaide","Australia/Brisbane","Australia/Melbourne","Australia/Perth","Australia/Sydney","Europe/Amsterdam","Europe/Berlin","Europe/Istanbul","Europe/London","Europe/Madrid","Europe/Moscow","Europe/Paris","Pacific/Auckland","Pacific/Honolulu"]; } catch { return ["Asia/Karachi","Europe/London","Asia/Dubai","America/New_York","Asia/Tokyo"]; } })();
const stamp = () => Date.now();
const commonZones = ["Asia/Karachi","Asia/Dubai","Asia/Riyadh","Asia/Kolkata","Asia/Dhaka","Europe/London","Europe/Paris","Europe/Istanbul","America/New_York","America/Los_Angeles","America/Toronto","Asia/Tokyo","Asia/Singapore","Australia/Sydney","Europe/Berlin","Europe/Moscow","Africa/Johannesburg","America/Chicago","America/Denver","America/Vancouver","America/Sao_Paulo","Asia/Seoul","Asia/Hong_Kong","Asia/Bangkok","Asia/Jakarta","Pacific/Auckland"];
const zoneCity = (zone:string) => zone.split("/").pop()!.replaceAll("_"," ");
const editorHtml = (body:string) => /<\/?(p|div|br|strong|em|b|i|u|ul|ol|li|h[1-6])\b/i.test(body) ? body : body.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\n/g,"<br>");

export default function App() {
  const [page,setPage] = useState<Page>("home");
  const [passcodeHash,setPasscodeHash] = useState(()=>localStorage.getItem("notedesk-passcode-hash")||""); const [locked,setLocked] = useState(()=>!!localStorage.getItem("notedesk-passcode-hash")); const [passcodeInput,setPasscodeInput] = useState(""); const [passcodeMessage,setPasscodeMessage] = useState("");
  const [notes,setNotes] = useState<Note[]>([]);
  const [tasks,setTasks] = useState<Task[]>([]);
  const [reminders,setReminders] = useState<Reminder[]>([]);
  const [selected,setSelected] = useState<number|null>(null); const [query,setQuery] = useState("");
  const [dark,setDark] = useState(localStorage.getItem("notedesk-theme") !== "light"); const [accent,setAccent] = useState(localStorage.getItem("notedesk-accent") || "violet"); const [status,setStatus] = useState("Saved on this device");
const [recording,setRecording] = useState(false);
const [recognizing,setRecognizing] = useState(false);
const [voiceLanguage,setVoiceLanguage] = useState<"ur-PK"|"en-US">("ur-PK");
const [transcript,setTranscript] = useState(
  () => localStorage.getItem("notedesk-voice-transcript") || ""
);
const [interim,setInterim] = useState("");  const [reminderTitle,setReminderTitle] = useState(""); const [reminderAt,setReminderAt] = useState(""); const [editingReminderId,setEditingReminderId] = useState<number|null>(null); const [use24,setUse24] = useState(localStorage.getItem("notedesk-24h") !== "false"); const [taskText,setTaskText] = useState("");
  const [driveClient,setDriveClient] = useState(import.meta.env.VITE_GOOGLE_CLIENT_ID || ""); const [busy,setBusy] = useState(false); const [installPrompt,setInstallPrompt] = useState<any>(null); const [mobileMenu,setMobileMenu] = useState(false);
  const [focusDuration,setFocusDuration] = useState(()=>Number(localStorage.getItem("notedesk-focus-duration"))||25); const [focusRemaining,setFocusRemaining] = useState(()=>Number(localStorage.getItem("notedesk-focus-remaining"))||25*60); const [focusRunning,setFocusRunning] = useState(false); const [stopwatchSeconds,setStopwatchSeconds] = useState(()=>Number(localStorage.getItem("notedesk-stopwatch"))||0); const [stopwatchRunning,setStopwatchRunning] = useState(false); const [clockTick,setClockTick] = useState(Date.now());
  const [zones,setZones] = useState<string[]>(()=>{try{return JSON.parse(localStorage.getItem("notedesk-zones")||"[\"Asia/Karachi\",\"Europe/London\",\"Asia/Dubai\",\"America/New_York\",\"Asia/Tokyo\"]")}catch{return ["Asia/Karachi","Europe/London","Asia/Dubai"]}});
  const [patchMissing,setPatchMissing] = useState(()=>localStorage.getItem("notedesk-patch-missing")||"");
  const [patchNext,setPatchNext] = useState(()=>localStorage.getItem("notedesk-patch-next")||"");
  const [patchTarget,setPatchTarget] = useState(()=>localStorage.getItem("notedesk-patch-target")||"");
  const [patchDeadline,setPatchDeadline] = useState(()=>localStorage.getItem("notedesk-patch-deadline")||"");
  const [patchLocked,setPatchLocked] = useState(()=>localStorage.getItem("notedesk-patch-locked")==="true");
  const [intermissionRule,setIntermissionRule] = useState(()=>localStorage.getItem("notedesk-intermission-rule")||"When stuck, write the next visible action — not the whole plan.");
  const [breatherRemaining,setBreatherRemaining] = useState(120);
  const [breatherRunning,setBreatherRunning] = useState(false);
  const [snackMinutes,setSnackMinutes] = useState(()=>Number(localStorage.getItem("notedesk-snack-minutes"))||10);
  const [snackRemaining,setSnackRemaining] = useState(()=>((Number(localStorage.getItem("notedesk-snack-minutes"))||10)*60));
  const [snackRunning,setSnackRunning] = useState(false);
  const [newZone,setNewZone] = useState("America/Toronto"); const [clockSettingsOpen,setClockSettingsOpen] = useState(false); const [zoneSearch,setZoneSearch] = useState(""); const [penColor,setPenColor] = useState("#8b5cf6"); const [penSize,setPenSize] = useState(3); const [drawTool,setDrawTool] = useState("pen"); const [ideaText,setIdeaText] = useState(""); const [ideas,setIdeas] = useState<string[]>(()=>{try{return JSON.parse(localStorage.getItem("notedesk-ideas")||"[]")}catch{return []}});
 const canvasRef = useRef<HTMLCanvasElement>(null);
const recognitionRef = useRef<any>(null);
const drawing = useRef(false);
const drawStartPoint = useRef<{x:number;y:number}|null>(null);
const recognitionFinalRef = useRef(transcript);
  async function hashPasscode(value:string){const bytes=new TextEncoder().encode(value);const digest=await crypto.subtle.digest("SHA-256",bytes);return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join("")}
  async function savePasscode(){if(passcodeInput.length<4){setPasscodeMessage("Use at least 4 characters.");return}try{const hash=await hashPasscode(passcodeInput);localStorage.setItem("notedesk-passcode-hash",hash);setPasscodeHash(hash);setLocked(false);setPasscodeInput("");setPasscodeMessage("Passcode enabled for this browser.")}catch{setPasscodeMessage("Passcode protection is unavailable in this browser context.")}}
  async function unlockApp(){try{if(await hashPasscode(passcodeInput)===passcodeHash){setLocked(false);setPasscodeInput("");setPasscodeMessage("")}else setPasscodeMessage("Incorrect passcode.")}catch{setPasscodeMessage("Could not verify the passcode.")}}
  function removePasscode(){if(!confirm("Turn off the NoteDesk passcode lock on this browser?"))return;localStorage.removeItem("notedesk-passcode-hash");setPasscodeHash("");setLocked(false);setPasscodeInput("");setPasscodeMessage("Passcode protection disabled.")}
 async function refresh() {
  setNotes(await db.notes.orderBy("updatedAt").reverse().toArray());
  setTasks(await db.tasks.orderBy("createdAt").reverse().toArray());
  setReminders(await db.reminders.orderBy("at").toArray());
}  useEffect(()=>{refresh();},[]);
  useEffect(()=>{const handler=(e:any)=>{e.preventDefault();setInstallPrompt(e)};window.addEventListener("beforeinstallprompt",handler);return()=>window.removeEventListener("beforeinstallprompt",handler)},[]);
  useEffect(()=>{localStorage.setItem("notedesk-theme",dark?"dark":"light");document.documentElement.dataset.theme=dark?"dark":"light"},[dark]); useEffect(()=>{localStorage.setItem("notedesk-accent",accent);document.documentElement.dataset.accent=accent},[accent]);
  useEffect(()=>{localStorage.setItem("notedesk-voice-transcript",transcript)},[transcript]);
  useEffect(()=>{localStorage.setItem("notedesk-focus-duration",String(focusDuration));localStorage.setItem("notedesk-focus-remaining",String(focusRemaining));localStorage.setItem("notedesk-stopwatch",String(stopwatchSeconds))},[focusDuration,focusRemaining,stopwatchSeconds]);
  useEffect(()=>{localStorage.setItem("notedesk-24h",String(use24))},[use24]); useEffect(()=>{localStorage.setItem("notedesk-zones",JSON.stringify(zones))},[zones]); useEffect(()=>{localStorage.setItem("notedesk-ideas",JSON.stringify(ideas))},[ideas]);
  useEffect(()=>{if(!focusRunning)return;const id=window.setInterval(()=>setFocusRemaining(v=>{if(v<=1){setFocusRunning(false);if("Notification" in window&&Notification.permission==="granted")new Notification("NoteDesk",{body:"Your focus session is complete."});return 0}return v-1}),1000);return()=>clearInterval(id)},[focusRunning]);
  useEffect(()=>{if(!stopwatchRunning)return;const id=window.setInterval(()=>setStopwatchSeconds(v=>v+1),1000);return()=>clearInterval(id)},[stopwatchRunning]);
  useEffect(()=>{const id=window.setInterval(()=>setClockTick(Date.now()),1000);return()=>clearInterval(id)},[]);
  useEffect(()=>{localStorage.setItem("notedesk-patch-missing",patchMissing);localStorage.setItem("notedesk-patch-next",patchNext);localStorage.setItem("notedesk-patch-target",patchTarget);localStorage.setItem("notedesk-patch-deadline",patchDeadline);localStorage.setItem("notedesk-patch-locked",String(patchLocked));localStorage.setItem("notedesk-intermission-rule",intermissionRule)},[patchMissing,patchNext,patchTarget,patchDeadline,patchLocked,intermissionRule]);
  useEffect(()=>{localStorage.setItem("notedesk-snack-minutes",String(snackMinutes))},[snackMinutes]);
  useEffect(()=>{if(!breatherRunning&&!snackRunning)return;const id=window.setInterval(()=>{if(breatherRunning)setBreatherRemaining(v=>{if(v<=1){setBreatherRunning(false);setStatus("Two-minute breather complete. Ease back into your task.");return 0}return v-1});if(snackRunning)setSnackRemaining(v=>{if(v<=1){setSnackRunning(false);setStatus("Snack timer finished. Your break is ready.");return 0}return v-1})},1000);return()=>clearInterval(id)},[breatherRunning,snackRunning]);

  useEffect(()=>{const id=window.setInterval(async()=>{const all=await db.reminders.toArray().catch(()=>[]);let changed=false;for(const r of all){if(!r.notified&&new Date(r.at).getTime()<=Date.now()){if("Notification" in window&&Notification.permission==="granted")new Notification("NoteDesk reminder",{body:r.title});await db.reminders.update(r.id!,{notified:true});changed=true}}if(changed)refresh()},15000);return()=>clearInterval(id)},[]);
  useEffect(()=>{if(page==="sketch"&&canvasRef.current){const c=canvasRef.current,ctx=c.getContext("2d")!;ctx.lineCap="round";ctx.lineJoin="round";ctx.strokeStyle=penColor;ctx.lineWidth=penSize}},[page,penColor,penSize]);

  const filtered=useMemo(()=>notes.filter(n=>!n.archived&&(n.title+" "+n.body+" "+n.tags.join(" ")).toLowerCase().includes(query.toLowerCase())),[notes,query]);
  const trashed=notes.filter(n=>n.archived); const activeNote=notes.find(n=>n.id===selected&&!n.archived);
  async function createNote(){const id=await db.notes.add({title:"Untitled note",body:"",createdAt:stamp(),updatedAt:stamp(),pinned:false,archived:false,tags:[]});await refresh();setSelected(id);setPage("notes")}
  async function updateNote(patch:Partial<Note>){if(!selected)return;await db.notes.update(selected,{...patch,updatedAt:stamp()});await refresh()}
  async function moveToTrash(id:number){await db.notes.update(id,{archived:true,updatedAt:stamp()});if(selected===id)setSelected(null);await refresh();setStatus("Note moved to Trash.")}
  async function restoreNote(id:number){await db.notes.update(id,{archived:false,updatedAt:stamp()});await refresh();setStatus("Note restored.")}
  function beginEditReminder(r:Reminder){const d=new Date(r.at);const local=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);setReminderTitle(r.title);setReminderAt(local);setEditingReminderId(r.id!);setStatus("Editing reminder.")}
  function cancelEditReminder(){setEditingReminderId(null);setReminderTitle("");setReminderAt("")}
  async function addReminder(){if(!reminderTitle.trim()||!reminderAt)return;const d=new Date(reminderAt);if(Number.isNaN(d.getTime())||d.getTime()<=Date.now()){setStatus("Choose a reminder time in the future.");return}if("Notification" in window&&Notification.permission==="default")await Notification.requestPermission();if(editingReminderId!==null){await db.reminders.update(editingReminderId,{title:reminderTitle.trim(),at:d.toISOString(),notified:false});setStatus("Reminder updated.")}else{await db.reminders.add({title:reminderTitle.trim(),at:d.toISOString(),notified:false});setStatus("Reminder added.")}cancelEditReminder();refresh()}
  async function deleteReminder(id:number){if(!confirm("Delete this reminder?"))return;await db.reminders.delete(id);if(editingReminderId===id)cancelEditReminder();await refresh();setStatus("Reminder deleted.")}
 
function startRecognition() {
  const Speech =
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition;

  if (!Speech) {
    setStatus(
      "Speech recognition is not supported in this browser. Try Google Chrome."
    );
    setRecording(false);
    return;
  }

  if (recognitionRef.current) {
    try {
      recognitionRef.current.stop();
    } catch {}
  }

  const rec = new Speech();

  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = voiceLanguage;

  rec.onresult = (e: any) => {
    let finalText = "";
    let temporaryText = "";

    for (let i = e.resultIndex; i < e.results.length; i++) {
      const recognisedText = e.results[i][0].transcript;

      if (e.results[i].isFinal) {
        finalText += recognisedText + " ";
      } else {
        temporaryText += recognisedText;
      }
    }

    if (finalText) {
      recognitionFinalRef.current += finalText;
      setTranscript(recognitionFinalRef.current);
    }

    setInterim(temporaryText);
  };

  rec.onerror = (e: any) => {
    if (e.error === "not-allowed") {
      setStatus("Microphone permission denied. Allow microphone access.");
      setRecording(false);
    } else if (e.error !== "no-speech") {
      setStatus("Speech recognition interrupted. Your captured text is kept.");
    }
  };

  rec.onend = () => {
    setRecognizing(false);
  };

  try {
    recognitionRef.current = rec;
    rec.start();
    setRecognizing(true);
  } catch {
    setRecognizing(false);
    setStatus("Could not start speech recognition. Please try again.");
  }
}

function startRecording() {
  // Continue from the autosaved transcript instead of replacing it.
  recognitionFinalRef.current = transcript;
  setInterim("");
  setRecording(true);
  startRecognition();
}

function pauseTranscription() {
  if (interim.trim()) {
    recognitionFinalRef.current += interim + " ";
    setTranscript(recognitionFinalRef.current);
  }

  setInterim("");

  try {
    recognitionRef.current?.stop();
  } catch {}

  setRecognizing(false);
  setStatus("Transcription paused. Your recognised text is محفوظ.");
}

function resumeTranscription() {
  if (recording && !recognizing) {
    startRecognition();
  }
}

function stopRecording() {
  if (interim.trim()) {
    recognitionFinalRef.current += interim + " ";
    setTranscript(recognitionFinalRef.current);
  }

  setInterim("");

  try {
    recognitionRef.current?.stop();
  } catch {}

  recognitionRef.current = null;
  setRecognizing(false);
  setRecording(false);
  setStatus("Transcription completed. Your text is ready to save.");
}

async function saveTranscriptAsNote() {
  const text = (transcript + " " + interim).trim();

  if (!text) {
    setStatus("There is no transcript to save.");
    return;
  }

  await db.notes.add({
    title: "Voice note",
    body: text,
    createdAt: stamp(),
    updatedAt: stamp(),
    pinned: false,
    archived: false,
    tags: ["voice"]
  });

  // Keep the working transcript in Transcribe after saving a copy as a note.
  await refresh();
  setStatus("Transcript saved as a normal text note. Your working transcript is still محفوظ.");
}
  function point(e:React.PointerEvent<HTMLCanvasElement>){const r=e.currentTarget.getBoundingClientRect();return{x:(e.clientX-r.left)*e.currentTarget.width/r.width,y:(e.clientY-r.top)*e.currentTarget.height/r.height}}
  function drawStart(e:React.PointerEvent<HTMLCanvasElement>){drawing.current=true;e.currentTarget.setPointerCapture(e.pointerId);const p=point(e);drawStartPoint.current=p;const c=canvasRef.current!.getContext("2d")!;c.beginPath();c.moveTo(p.x,p.y)}
  function drawMove(e:React.PointerEvent<HTMLCanvasElement>){if(!drawing.current)return;const p=point(e),start=drawStartPoint.current!,c=canvasRef.current!.getContext("2d")!;if(drawTool==="pen"){c.lineTo(p.x,p.y);c.stroke()}}
  function drawEnd(e:React.PointerEvent<HTMLCanvasElement>){if(!drawing.current)return;drawing.current=false;const p=point(e),s=drawStartPoint.current!,c=canvasRef.current!.getContext("2d")!;if(drawTool!=="pen"){c.beginPath();if(drawTool==="line"){c.moveTo(s.x,s.y);c.lineTo(p.x,p.y)}else if(drawTool==="rect"){c.rect(s.x,s.y,p.x-s.x,p.y-s.y)}else if(drawTool==="circle"){const rx=(p.x-s.x)/2,ry=(p.y-s.y)/2;c.ellipse(s.x+rx,s.y+ry,Math.abs(rx),Math.abs(ry),0,0,Math.PI*2)}c.stroke()}}
  function downloadSketch(){const a=document.createElement("a");a.download="notedesk-sketch.png";a.href=canvasRef.current!.toDataURL("image/png");a.click()}
  function addIdea(){if(ideaText.trim()){setIdeas(v=>[...v,ideaText.trim()]);setIdeaText("")}}
  async function doBackup(){setBusy(true);try{await backupToDrive();setStatus("Backup completed in Google Drive.")}catch(e:any){setStatus(e.message||"Backup failed.")}finally{setBusy(false)}}
  async function connectDrive(){try{setBusy(true);await connectGoogleDrive(driveClient);setStatus("Google Drive connected for this session.")}catch(e:any){setStatus(e.message)}finally{setBusy(false)}}
  function exportData(){Promise.all([db.notes.toArray(),db.tasks.toArray(),db.reminders.toArray()]).then(data=>{const blob=new Blob([JSON.stringify({notes:data[0],tasks:data[1],reminders:data[2],ideas,exportedAt:new Date().toISOString()},null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="notedesk-export.json";a.click()})}
  const timeFormat=(iso:string)=>new Intl.DateTimeFormat(undefined,{dateStyle:"medium",timeStyle:"short",hour12:!use24}).format(new Date(iso));

  return <><div className={`app-shell ${locked?"app-locked":""}`}><aside className={`sidebar ${mobileMenu?"open":""}`}>
    <div className="brand"><div className="brand-mark">N</div><div><strong>NoteDesk</strong><small>PERSONAL WORKSPACE</small></div><button className="mobile-close icon-btn" onClick={()=>setMobileMenu(false)}><X size={18}/></button></div>
    <div className="nav-label">WORKSPACE</div>
    {pages.map(p=><button key={p.id} className={`nav-item ${page===p.id?"active":""}`} onClick={()=>{setPage(p.id);setMobileMenu(false)}}><p.icon size={18}/>{p.label}{p.id==="notes"&&<span>{notes.filter(n=>!n.archived).length}</span>}{p.id==="home"&&(focusRunning||stopwatchRunning)&&<i className="running-dot" title="A timer is running"/>}</button>)}
    <button className="nav-item" onClick={()=>{setPage("trash");setSelected(null);setMobileMenu(false)}}><Trash2 size={18}/> Trash <span>{trashed.length}</span></button>
    <div className="sidebar-bottom"><div className="storage-indicator"><span className="online-dot"/> Stored locally<small>Sync when connected</small>{(focusRunning||stopwatchRunning)&&<small className="live-status"><i/> {focusRunning?"Focus timer running":"Stopwatch running"}</small>}</div><button className="nav-item" onClick={()=>setPage("settings")}><Cloud size={18}/> Backup & settings</button></div>
  </aside>{mobileMenu&&<div className="scrim" onClick={()=>setMobileMenu(false)}/>}
  <main className="main"><header className="topbar"><button className="icon-btn menu-btn" onClick={()=>setMobileMenu(true)}><Menu/></button><div className="crumb">Workspace <span>/</span> {page==="settings"?"Settings":page==="trash"?"Trash":pages.find(p=>p.id===page)?.label||"Home"}</div><div className="top-actions"><button className="icon-btn" title="Toggle theme" onClick={()=>setDark(!dark)}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button>{installPrompt&&<button className="install-btn" onClick={()=>{installPrompt.prompt();setInstallPrompt(null)}}>Install app</button>}</div></header>
  <div className="content">
    {page==="home"&&<><div className="page-heading home-heading"><div><div className="eyebrow">YOUR PRODUCTIVITY SPACE</div><h1>Good {new Date().getHours()<12?"morning":new Date().getHours()<18?"afternoon":"evening"}</h1><p>{new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric",year:"numeric"})} · Your day, in one place.</p></div><button className="primary-btn" onClick={createNote}><Plus size={16}/> New note</button></div>
      <style>{`
        .intermission-wrap{margin:22px 0 26px;display:grid;grid-template-columns:minmax(0,1.5fr) minmax(260px,1fr);gap:16px}
        .intermission-main,.intermission-side{min-width:0}
        .intermission-steps{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:14px}
        .intermission-card{background:var(--panel,rgba(255,255,255,.025));border:1px solid var(--border,rgba(148,163,184,.18));border-radius:16px;padding:16px}
        .intermission-card h3{font-size:16px;margin:5px 0 7px}
        .intermission-card p{font-size:12px;line-height:1.55;color:var(--muted,#94a3b8);margin:0 0 12px}
        .intermission-card input,.intermission-card textarea{width:100%;box-sizing:border-box;border:1px solid var(--border,rgba(148,163,184,.22));border-radius:9px;background:var(--input,rgba(15,23,42,.35));color:inherit;padding:10px 11px;margin:5px 0 9px;font:inherit;font-size:13px}
        .intermission-card textarea{min-height:66px;resize:vertical}
        .intermission-card label{display:block;font-size:11px;color:var(--muted,#94a3b8);margin-top:5px}
        .intermission-card .timer-number{font-size:32px;font-weight:700;letter-spacing:1px;font-variant-numeric:tabular-nums;margin:10px 0}
        .intermission-timers{display:grid;grid-template-columns:1fr 1fr;gap:12px}
        .intermission-rule{padding:14px 16px;border-radius:14px;background:rgba(139,92,246,.09);border:1px solid rgba(139,92,246,.22);margin-top:13px}
        .intermission-rule input{width:100%;box-sizing:border-box;background:transparent;color:inherit;border:0;border-bottom:1px solid rgba(139,92,246,.3);padding:8px 0;font:inherit;font-size:13px}
        .intermission-kicker{font-size:10px;font-weight:700;letter-spacing:.15em;text-transform:uppercase;color:var(--muted,#94a3b8)}
        .intermission-muted{font-size:11px;color:var(--muted,#94a3b8)}
        @media(max-width:850px){.intermission-wrap{grid-template-columns:1fr}.intermission-timers{grid-template-columns:1fr 1fr}}
        @media(max-width:560px){.intermission-steps,.intermission-timers{grid-template-columns:1fr}}
      `}</style>
      <section className="intermission-wrap">
        <div className="intermission-main panel">
          <div className="home-widget-head"><div><div className="section-title">PRODUCTIVITY RESET</div><h2>Get unstuck, then move</h2></div><span className={`focus-pill ${patchLocked?"live-pill":""}`}>{patchLocked?"PATCH LOCKED":"TWO SMALL STEPS"}</span></div>
          <div className="intermission-steps">
            <div className="intermission-card">
              <div className="intermission-kicker">Step 01 · 60 seconds</div>
              <h3>Name the gap in plain ink</h3>
              <p>Don't re-plan the whole project. Write one plain sentence that exposes the snag, then choose the smallest next move.</p>
              <label>Missing: the exact thing</label>
              <textarea value={patchMissing} onChange={e=>{setPatchMissing(e.target.value);setPatchLocked(false)}} placeholder="What exactly is missing or blocking me?"/>
              <label>So next move is: the smallest action</label>
              <textarea value={patchNext} onChange={e=>{setPatchNext(e.target.value);setPatchLocked(false)}} placeholder="What can I do next in a few minutes?"/>
              <button className="primary-btn" disabled={!patchMissing.trim()||!patchNext.trim()} onClick={()=>{setPatchLocked(true);setStatus("Your one-line patch is locked. Move to Step 2.")}}>{patchLocked?"Patch locked ✓":"Lock 1-line patch"}</button>
            </div>
            <div className="intermission-card">
              <div className="intermission-kicker">Step 02 · 30 seconds</div>
              <h3>Quarantine the “ample time” lie</h3>
              <p>Choose a real deadline and one concrete thing you will finish by then.</p>
              <label>Deadline</label>
              <input type="datetime-local" value={patchDeadline} onChange={e=>setPatchDeadline(e.target.value)}/>
              <label>One concrete thing I will finish by that time</label>
              <textarea value={patchTarget} onChange={e=>setPatchTarget(e.target.value)} placeholder="A visible result I can point to..."/>
              <div className="intermission-muted">Real clock now: {new Date(clockTick).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</div>
            </div>
          </div>
          <div className="intermission-rule">
            <div className="intermission-kicker">Intermission · one-line rule / trick</div>
            <input aria-label="Intermission productivity rule" value={intermissionRule} onChange={e=>setIntermissionRule(e.target.value)} placeholder="Write a short rule that helps you get unstuck"/>
          </div>
        </div>
        <div className="intermission-side panel">
          <div className="home-widget-head"><div><div className="section-title">SHORT BREAKS</div><h2>Intermission timers</h2></div><Timer size={19}/></div>
          <div className="intermission-timers">
            <div className="intermission-card">
              <div className="intermission-kicker">Optional breather · 2 min</div>
              <h3>Step away briefly</h3>
              <p>Stand up, breathe, stare at a wall — do not press play.</p>
              <div className="timer-number">{String(Math.floor(breatherRemaining/60)).padStart(2,"0")}:{String(breatherRemaining%60).padStart(2,"0")}</div>
              <div className="button-row"><button className="primary-btn" onClick={()=>{if(breatherRemaining===0)setBreatherRemaining(120);setBreatherRunning(v=>!v)}}>{breatherRunning?<Pause size={14}/>:<Play size={14}/>} {breatherRunning?"Pause":"Start"}</button><button className="secondary-btn" onClick={()=>{setBreatherRunning(false);setBreatherRemaining(120)}}><RotateCcw size={14}/></button></div>
            </div>
            <div className="intermission-card">
              <div className="intermission-kicker">Snack timer</div>
              <h3>Take a proper pause</h3>
              <p>A small break timer. Set the minutes, start it, and return when it ends.</p>
              <label>Minutes</label>
              <input type="number" min="1" max="60" value={snackMinutes} disabled={snackRunning} onChange={e=>{const m=Math.max(1,Math.min(60,Number(e.target.value)||1));setSnackMinutes(m);setSnackRemaining(m*60)}}/>
              <div className="timer-number">{String(Math.floor(snackRemaining/60)).padStart(2,"0")}:{String(snackRemaining%60).padStart(2,"0")}</div>
              <div className="button-row"><button className="primary-btn" onClick={()=>{if(snackRemaining===0)setSnackRemaining(snackMinutes*60);setSnackRunning(v=>!v)}}>{snackRunning?<Pause size={14}/>:<Play size={14}/>} {snackRunning?"Pause":"Start"}</button><button className="secondary-btn" onClick={()=>{setSnackRunning(false);setSnackRemaining(snackMinutes*60)}}><RotateCcw size={14}/></button></div>
            </div>
          </div>
        </div>
      </section>
      <section className="home-pinned-section"><div className="home-section-heading"><div><div className="section-title">QUICK ACCESS</div><h2>Pinned notes</h2></div><button className="text-btn" onClick={()=>setPage("notes")}>All notes <span>→</span></button></div><div className="pinned-note-grid">{notes.filter(n=>n.pinned&&!n.archived).length?notes.filter(n=>n.pinned&&!n.archived).map(n=><button className="pinned-note-card" key={n.id} onClick={()=>{setSelected(n.id!);setPage("notes")}}><span className="pin-label">PINNED NOTE</span><strong>{n.title||"Untitled note"}</strong><p>{n.body.replace(/<[^>]*>/g," ").replace(/&nbsp;/g," ").slice(0,150)||"Open this note to continue writing."}</p><small>Updated {new Date(n.updatedAt).toLocaleDateString()}</small></button>):<div className="home-empty-card"><BookOpen size={22}/><strong>No pinned notes yet</strong><p>Pin useful notes and they will appear here.</p><button className="secondary-btn" onClick={()=>setPage("notes")}>Open notes</button></div>}</div></section>
      <div className="home-widget-grid"><section className="panel home-clock-widget"><div className="home-widget-head"><div><div className="section-title">WORLD CLOCK</div><h2>Time zones</h2></div><button className="icon-btn" title="Clock settings" onClick={()=>setClockSettingsOpen(v=>!v)}><Settings2 size={18}/></button></div><div className="home-clock-list">{zones.map(zone=><div className="home-clock-line" key={zone}><span>{zoneCity(zone)}</span><strong>{new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hour12:!use24}).format(clockTick)}</strong><small>{new Intl.DateTimeFormat("en",{timeZone:zone,weekday:"short",day:"numeric",month:"short"}).format(clockTick)}</small></div>)}</div>{clockSettingsOpen&&<div className="clock-settings-popover"><div className="panel-heading-row"><strong>Clock settings</strong><button className="icon-btn" onClick={()=>setClockSettingsOpen(false)}><X size={15}/></button></div><label className="clock-toggle"><input type="checkbox" checked={use24} onChange={e=>setUse24(e.target.checked)}/> 24-hour time</label><label className="field-label">Find a timezone</label><input value={zoneSearch} onChange={e=>setZoneSearch(e.target.value)} placeholder="Search city or timezone…"/><select value={newZone} onChange={e=>setNewZone(e.target.value)}>{allTimeZones.filter(z=>!zones.includes(z)&&z.toLowerCase().includes(zoneSearch.toLowerCase())).map(z=><option key={z} value={z}>{zoneCity(z)} — {z}</option>)}</select><button className="primary-btn" disabled={zones.includes(newZone)} onClick={()=>setZones(v=>[...v,newZone])}><Plus size={14}/> Add timezone</button><div className="clock-settings-selected">{zones.map(z=><span key={z}>{zoneCity(z)} <button onClick={()=>setZones(v=>v.filter(x=>x!==z))} aria-label={`Remove ${z}`}>×</button></span>)}</div><small className="muted">Timezone list is populated from this browser’s IANA timezone database.</small></div>}</section>
      <section className="panel home-focus-widget"><div className="home-widget-head"><div><div className="section-title">FOCUS TIMER</div><h2>Deep work</h2></div><span className={`focus-pill ${focusRunning?"live-pill":""}`}>{focusRunning?"RUNNING":"READY"}</span></div><div className="home-timer-display">{String(Math.floor(focusRemaining/60)).padStart(2,"0")}:{String(focusRemaining%60).padStart(2,"0")}</div><div className="home-focus-controls"><label>Minutes <input type="number" min="1" max="720" value={focusDuration} onChange={e=>{const m=Math.max(1,Math.min(720,Number(e.target.value)||1));setFocusDuration(m);setFocusRemaining(m*60);setFocusRunning(false)}}/></label><button className="primary-btn" onClick={()=>{if(focusRemaining===0){setFocusRemaining(focusDuration*60);setFocusRunning(true)}else setFocusRunning(v=>!v)}}>{focusRunning?<Pause size={15}/>:<Play size={15}/>} {focusRunning?"Pause":"Start"}</button><button className="secondary-btn" onClick={()=>{setFocusRunning(false);setFocusRemaining(focusDuration*60)}}><RotateCcw size={15}/></button></div><div className="home-stopwatch"><div><span className="section-title">STOPWATCH</span><strong>{String(Math.floor(stopwatchSeconds/3600)).padStart(2,"0")}:{String(Math.floor((stopwatchSeconds%3600)/60)).padStart(2,"0")}:{String(stopwatchSeconds%60).padStart(2,"0")}</strong></div><div className="button-row"><button className="secondary-btn" onClick={()=>setStopwatchRunning(v=>!v)}>{stopwatchRunning?<Pause size={14}/>:<Play size={14}/>} {stopwatchRunning?"Pause":"Start"}</button><button className="text-btn" onClick={()=>{setStopwatchRunning(false);setStopwatchSeconds(0)}}>Reset</button></div></div></section></div>
      <section className="panel home-calendar-widget"><div className="home-section-heading"><div><div className="section-title">PLAN AHEAD</div><h2>Calendar & reminders</h2></div></div><form className="reminder-form" onSubmit={e=>{e.preventDefault();addReminder()}}><input value={reminderTitle} onChange={e=>setReminderTitle(e.target.value)} placeholder="Reminder title"/><input type="datetime-local" value={reminderAt} onChange={e=>setReminderAt(e.target.value)} aria-label="Reminder date and time"/><button className="primary-btn">{editingReminderId!==null?"Save reminder":"Add reminder"}</button>{editingReminderId!==null&&<button type="button" className="secondary-btn" onClick={cancelEditReminder}>Cancel</button>}</form><CalendarView reminders={reminders} onEdit={r=>beginEditReminder(r)} onDelete={deleteReminder}/></section>
    </>}
    {page==="notes"&&<><div className="page-heading"><div><div className="eyebrow">YOUR THOUGHTS, IN ONE PLACE</div><h1>Notes</h1><p>Capture an idea before it disappears.</p></div><button className="primary-btn" onClick={createNote}><Plus size={17}/> Create note</button></div><div className="notes-layout"><section className="note-list-panel"><div className="searchbox"><Search size={17}/><input placeholder="Search notes..." value={query} onChange={e=>setQuery(e.target.value)}/></div>{filtered.map(n=><button key={n.id} className={`note-row ${selected===n.id?"chosen":""}`} onClick={()=>setSelected(n.id!)}><div className="note-row-top"><strong>{n.title||"Untitled note"}</strong>{n.pinned&&<span>PINNED</span>}</div><p>{n.body.replace(/<[^>]*>/g,"").slice(0,90)||"No additional text"}</p><small>{new Date(n.updatedAt).toLocaleDateString()}</small></button>)}{!filtered.length&&<div className="empty">No notes yet. Create your first note.</div>}</section>
      <section className="editor-panel">{activeNote?<><div className="editor-tools"><span>Autosaved locally</span><div><button className="text-btn" onClick={()=>updateNote({pinned:!activeNote.pinned})}>{activeNote.pinned?"Unpin":"Pin"}</button><button className="icon-btn danger" title="Move to Trash" onClick={()=>moveToTrash(selected!)}><Trash2 size={17}/></button></div></div><input className="title-input" value={activeNote.title} onChange={e=>updateNote({title:e.target.value})} placeholder="Note title"/><div className="rich-toolbar"><select aria-label="Font family" onChange={e=>document.execCommand("fontName",false,e.target.value)}><option value="Arial">Arial</option><option value="Georgia">Georgia</option><option value="Verdana">Verdana</option><option value="Times New Roman">Times New Roman</option><option value="Courier New">Courier New</option></select><select aria-label="Font size" defaultValue="3" onChange={e=>document.execCommand("fontSize",false,e.target.value)}><option value="2">Small</option><option value="3" selected>Normal</option><option value="4">Large</option><option value="5">Very large</option><option value="6">Huge</option></select><button onClick={()=>document.execCommand("bold") }><b>B</b></button><button onClick={()=>document.execCommand("italic")}><i>I</i></button><button onClick={()=>document.execCommand("underline")}><u>U</u></button><label title="Text colour"><input type="color" defaultValue="#202020" onChange={e=>document.execCommand("foreColor",false,e.target.value)}/></label><button onClick={()=>document.execCommand("insertUnorderedList")}>• List</button><button onClick={()=>document.execCommand("insertOrderedList")}>1. List</button></div><div className="rich-editor" contentEditable suppressContentEditableWarning onInput={e=>{if(selected)db.notes.update(selected,{body:e.currentTarget.innerHTML,updatedAt:stamp()})}} onBlur={()=>refresh()} dangerouslySetInnerHTML={{__html:editorHtml(activeNote.body)}} data-placeholder="Start writing your note..."/></>:<div className="editor-empty"><BookOpen size={32}/><h3>Select a note</h3><p>Choose a note from the list or create a new one.</p></div>}</section></div></>}
    {page==="ideas"&&<MindMap/>}
  
{page==="voice" && <>
  <div className="page-heading">
    <div>
      <div className="eyebrow">SPEAK YOUR THOUGHTS</div>
      <h1>Transcribe</h1>
      <p>Convert Urdu and English speech into editable text.</p>
    </div>
  </div>

  <section className="panel voice-panel">
    <div className={`mic-orb ${recognizing ? "recording" : ""}`}>
      <Mic size={34}/>
    </div>

    <h2>
      {recognizing
        ? "Listening to your speech..."
        : recording
          ? "Transcription paused"
          : "Ready to transcribe"}
    </h2>

    <p className="muted">
      Select your language, speak naturally and your words will appear
      below. Only text is kept by NoteDesk. No audio recording is saved.
    </p>

    <div className="voice-language">
      <label htmlFor="voice-language-select">
        Transcription language
      </label>

      <select
        id="voice-language-select"
        value={voiceLanguage}
        disabled={recording}
        onChange={e => {
          setVoiceLanguage(e.target.value as "ur-PK" | "en-US");
          // Keep the existing text when switching recognition language.
          recognitionFinalRef.current = transcript;
          setInterim("");
        }}
      >
        <option value="ur-PK">Urdu (اردو)</option>
        <option value="en-US">English</option>
      </select>
    </div>

    <div className="voice-actions">
      {!recording ? (
        <button
          className="primary-btn"
          onClick={startRecording}
        >
          <Mic size={16}/> Start transcription
        </button>
      ) : <>
        <button
          className="secondary-btn"
          onClick={recognizing ? pauseTranscription : resumeTranscription}
        >
          {recognizing ? <Pause size={16}/> : <Play size={16}/>}
          {recognizing ? "Pause" : "Resume"}
        </button>

        <button
          className="stop-btn"
          onClick={stopRecording}
        >
          Stop transcription
        </button>
      </>}
    </div>

    <div className="transcript-box">
      <div className="section-title">
        TRANSCRIPTION TEXT · AUTO-SAVED
      </div>

      <textarea
        dir="auto"
        value={transcript + (interim ? " " + interim : "")}
        onChange={e => {
          setTranscript(e.target.value);
          recognitionFinalRef.current = e.target.value;
          setInterim("");
        }}
        placeholder="آپ کی آواز یہاں تحریر میں تبدیل ہوگی... / Your recognised speech will appear here..."
      />
      <p className="tiny muted">Your text is saved automatically on this device and stays here until you choose Clear text. Switching Urdu/English will not delete it.</p>

      <div className="button-row">
        <button
          className="primary-btn"
          onClick={saveTranscriptAsNote}
          disabled={!transcript.trim() && !interim.trim()}
        >
          <Plus size={16}/> Save as text note
        </button>

        <button
          className="text-btn"
          onClick={() => {
            setTranscript("");
            setInterim("");
            recognitionFinalRef.current = "";
            localStorage.removeItem("notedesk-voice-transcript");
          }}
        >
          Clear text
        </button>
      </div>
    </div>
  </section>
</>}
    {page==="sketch"&&<Sketchpad/>}
    {page==="settings"&&<><div className="page-heading"><div><div className="eyebrow">YOUR DATA, YOUR CONTROL</div><h1>Backup & settings</h1><p>Local-first storage with optional Google Drive backup.</p></div></div><section className="panel"><h2><Cloud size={19}/> Google Drive backup</h2><p className="muted">Connect your Google account to create or update a private JSON backup file in your Drive.</p><label className="field-label">Google OAuth Client ID</label><input className="wide-input" value={driveClient} onChange={e=>setDriveClient(e.target.value)} placeholder="Your Google Web OAuth client ID"/><div className="button-row"><button className="secondary-btn" disabled={busy||!driveClient} onClick={connectDrive}>Connect Google Drive</button><button className="primary-btn" disabled={busy} onClick={doBackup}><Cloud size={16}/>{busy?"Working...":"Back up now"}</button></div></section><section className="panel"><h2>Appearance</h2><div className="setting-row"><div><strong>App mode</strong><small>Choose light or dark appearance.</small></div><div className="appearance-toggle"><button className={`secondary-btn ${!dark?"selected": ""}`} onClick={()=>setDark(false)}><Sun size={15}/> Light</button><button className={`secondary-btn ${dark?"selected": ""}`} onClick={()=>setDark(true)}><Moon size={15}/> Dark</button></div></div><div className="setting-row accent-setting"><div><strong>App colour</strong><small>Choose an accent colour for buttons, highlights and active navigation.</small></div><div className="accent-options">{[{id:"violet",label:"Violet",color:"#8b5cf6"},{id:"blue",label:"Blue",color:"#3b82f6"},{id:"teal",label:"Teal",color:"#0d9488"},{id:"green",label:"Green",color:"#16a34a"},{id:"rose",label:"Rose",color:"#e11d48"},{id:"amber",label:"Amber",color:"#d97706"}].map(c=><button key={c.id} title={c.label} aria-label={`${c.label} accent colour`} className={`accent-swatch ${accent===c.id?"active": ""}`} style={{background:c.color}} onClick={()=>setAccent(c.id)}/>)}</div></div></section><section className="panel"><h2>Notes passcode protection</h2><p className="muted">Add a passcode to lock NoteDesk on this browser. This is a convenience lock, not encryption of your stored notes.</p>{passcodeHash?<div className="button-row"><span className="upcoming">Passcode is enabled</span><button className="secondary-btn" onClick={()=>{setLocked(true);setPage("notes");setPasscodeInput("")}}>Lock NoteDesk now</button><button className="text-btn danger" onClick={removePasscode}>Disable passcode</button></div>:<div className="passcode-row"><input type="password" autoComplete="new-password" value={passcodeInput} onChange={e=>setPasscodeInput(e.target.value)} placeholder="Create a passcode (4+ characters)"/><button className="primary-btn" onClick={savePasscode}>Enable passcode</button></div>}{passcodeMessage&&<p className="tiny muted">{passcodeMessage}</p>}</section><section className="panel"><h2>Export your data</h2><p className="muted">Download a portable JSON copy of your notes, tasks and reminders.</p><button className="secondary-btn" onClick={exportData}><Download size={16}/> Export all data</button></section></>}
    {page==="trash"&&<><div className="page-heading"><div><div className="eyebrow">DELETED NOTES</div><h1>Trash</h1><p>Restore notes or permanently delete them.</p></div></div><section className="panel">{trashed.length?trashed.map(n=><div className="trash-row" key={n.id}><div><strong>{n.title||"Untitled note"}</strong><small>{new Date(n.updatedAt).toLocaleDateString()}</small></div><button className="secondary-btn" onClick={()=>restoreNote(n.id!)}><Restore size={15}/> Restore</button><button className="icon-btn danger" title="Delete permanently" onClick={async()=>{if(confirm("Permanently delete this note? This cannot be undone.")){await db.notes.delete(n.id!);refresh()}}}><Trash2 size={16}/></button></div>):<div className="empty">Trash is empty.</div>}</section></>}
  </div><footer className="statusbar"><span><i/> {status}</span><span>Developed by <strong>mediasaaz</strong></span></footer></main></div>{locked&&<div className="lock-screen"><div className="lock-card"><div className="brand-mark">N</div><h1>NoteDesk is locked</h1><p>Enter your passcode to continue.</p><form onSubmit={e=>{e.preventDefault();unlockApp()}}><input type="password" autoFocus autoComplete="current-password" value={passcodeInput} onChange={e=>setPasscodeInput(e.target.value)} placeholder="Passcode"/><button className="primary-btn">Unlock NoteDesk</button></form>{passcodeMessage&&<p className="lock-error">{passcodeMessage}</p>}</div></div>}</>;
}

