import { useEffect, useMemo, useRef, useState } from "react";
import { db, type Note, type Task, type Reminder } from "./db";
import { backupToDrive, connectGoogleDrive } from "./drive";
import { BookOpen, CalendarDays, CheckSquare, Cloud, Mic, Moon, PenLine, Plus, Search, Sun, Trash2, Download, Menu, X, Timer, Globe, Play, Pause, RotateCcw } from "lucide-react";

type Page = "notes" | "tasks" | "voice" | "sketch" | "calendar" | "focus" | "settings";
const pages: {id: Page; label: string; icon: any}[] = [
  {id:"notes",label:"Notes",icon:BookOpen},{id:"tasks",label:"Tasks",icon:CheckSquare},
  {id:"voice",label:"Voice",icon:Mic},{id:"sketch",label:"Sketchpad",icon:PenLine},
  {id:"calendar",label:"Calendar",icon:CalendarDays},{id:"focus",label:"Focus & world clock",icon:Timer}
];
const stamp = () => Date.now();

export default function App() {
  const [page,setPage] = useState<Page>("notes");
  const [notes,setNotes] = useState<Note[]>([]);
  const [tasks,setTasks] = useState<Task[]>([]);
  const [reminders,setReminders] = useState<Reminder[]>([]);
  const [selected,setSelected] = useState<number|null>(null);
  const [query,setQuery] = useState("");
  const [dark,setDark] = useState(localStorage.getItem("notedesk-theme") !== "light");
  const [status,setStatus] = useState("Saved on this device");
  const [recording,setRecording] = useState(false);
  const [audioUrl,setAudioUrl] = useState("");
  const [transcript,setTranscript] = useState("");
  const [reminderTitle,setReminderTitle] = useState("");
  const [reminderAt,setReminderAt] = useState("");
  const [taskText,setTaskText] = useState("");
  const [driveClient,setDriveClient] = useState(import.meta.env.VITE_GOOGLE_CLIENT_ID || "");
  const [busy,setBusy] = useState(false);
  const [installPrompt,setInstallPrompt] = useState<any>(null);
  const [mobileMenu,setMobileMenu] = useState(false);
  const [focusDuration,setFocusDuration] = useState(25);
  const [focusRemaining,setFocusRemaining] = useState(25*60);
  const [focusRunning,setFocusRunning] = useState(false);
  const [stopwatchSeconds,setStopwatchSeconds] = useState(0);
  const [stopwatchRunning,setStopwatchRunning] = useState(false);
  const [clockTick,setClockTick] = useState(Date.now());

  // Keep the focus timer, stopwatch and world clocks live while the app is open.
  useEffect(() => {
    if (!focusRunning) return;
    const timerId = window.setInterval(() => {
      setFocusRemaining((remaining) => {
        if (remaining <= 1) {
          window.clearInterval(timerId);
          setFocusRunning(false);
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification("NoteDesk", { body: "Your focus session is complete." });
          }
          return 0;
        }
        return remaining - 1;
      });
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [focusRunning]);

  useEffect(() => {
    if (!stopwatchRunning) return;
    const timerId = window.setInterval(() => setStopwatchSeconds((seconds) => seconds + 1), 1000);
    return () => window.clearInterval(timerId);
  }, [stopwatchRunning]);

  useEffect(() => {
    const timerId = window.setInterval(() => setClockTick(Date.now()), 1000);
    return () => window.clearInterval(timerId);
  }, []);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const recorderRef = useRef<MediaRecorder|null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<any>(null);
  const drawing = useRef(false);

  async function refresh() {
    setNotes((await db.notes.orderBy("updatedAt").reverse().toArray()));
    setTasks(await db.tasks.orderBy("createdAt").reverse().toArray());
    setReminders(await db.reminders.orderBy("at").toArray());
  }
  useEffect(()=>{ refresh(); },[]);
  useEffect(()=>{
    const handler=(e:any)=>{e.preventDefault();setInstallPrompt(e);};
    window.addEventListener("beforeinstallprompt",handler);
    return ()=>window.removeEventListener("beforeinstallprompt",handler);
  },[]);
  useEffect(()=>{
    localStorage.setItem("notedesk-theme",dark?"dark":"light");
    document.documentElement.dataset.theme=dark?"dark":"light";
  },[dark]);
  useEffect(()=>{
    const timer=window.setInterval(async()=>{
      const allReminders = await db.reminders.toArray().catch(() => []);
      let changed = false;
      for (const reminder of allReminders) {
        if (!reminder.notified && new Date(reminder.at).getTime() <= Date.now()) {
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification("NoteDesk reminder", { body: reminder.title });
          }
          await db.reminders.update(reminder.id!, { notified: true });
          changed = true;
        }
      }
      if (changed) refresh();
    },15000);
    return ()=>clearInterval(timer);
  },[]);
  useEffect(()=>{
    if(page==="sketch" && canvasRef.current){
      const c=canvasRef.current, ctx=c.getContext("2d")!;
      ctx.lineCap="round";ctx.lineJoin="round";ctx.strokeStyle="#8b5cf6";ctx.lineWidth=3;
    }
  },[page]);

  const filtered=useMemo(()=>notes.filter(n=>!n.archived && (n.title+" "+n.body+" "+n.tags.join(" ")).toLowerCase().includes(query.toLowerCase())),[notes,query]);
  const activeNote=notes.find(n=>n.id===selected);
  async function createNote(){
    const id=await db.notes.add({title:"Untitled note",body:"",createdAt:stamp(),updatedAt:stamp(),pinned:false,archived:false,tags:[]});
    await refresh();setSelected(id);setPage("notes");
  }
  async function updateNote(patch:Partial<Note>){
    if(!selected)return;
    await db.notes.update(selected,{...patch,updatedAt:stamp()});await refresh();
  }
  async function addTask(){
    if(!taskText.trim())return;
    await db.tasks.add({text:taskText.trim(),done:false,createdAt:stamp()});setTaskText("");refresh();
  }
  async function addReminder(){
    if(!reminderTitle.trim()||!reminderAt)return;
    const reminderDate = new Date(reminderAt);
    if (Number.isNaN(reminderDate.getTime()) || reminderDate.getTime() <= Date.now()) {
      setStatus("Choose a reminder time in the future.");
      return;
    }
    if("Notification" in window && Notification.permission==="default") await Notification.requestPermission();
    await db.reminders.add({title:reminderTitle,at:reminderDate.toISOString(),notified:false});
    setReminderTitle("");setReminderAt("");refresh();
  }
  async function startRecording(){
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      const recorder=new MediaRecorder(stream);chunksRef.current=[];
      recorder.ondataavailable=e=>chunksRef.current.push(e.data);
      recorder.onstop=()=>{const blob=new Blob(chunksRef.current,{type:recorder.mimeType||"audio/webm"});setAudioUrl(URL.createObjectURL(blob));stream.getTracks().forEach(t=>t.stop());};
      recorder.start();recorderRef.current=recorder;setRecording(true);
      const Speech=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition;
      if(Speech){const recognition=new Speech();recognition.continuous=true;recognition.interimResults=true;recognition.lang=navigator.language||"en-US";recognition.onresult=(e:any)=>{let s="";for(let i=e.resultIndex;i<e.results.length;i++)s+=e.results[i][0].transcript+" ";setTranscript(s);};recognition.start();recognitionRef.current=recognition;}
      else setStatus("Recording started. Speech-to-text is not supported by this browser.");
    }catch{setStatus("Microphone permission was denied or unavailable.");}
  }
  function stopRecording(){recorderRef.current?.stop();recognitionRef.current?.stop();setRecording(false);}
  function saveTranscriptAsNote(){if(!transcript.trim())return;db.notes.add({title:"Voice note",body:transcript,createdAt:stamp(),updatedAt:stamp(),pinned:false,archived:false,tags:["voice"]}).then(()=>{refresh();setTranscript("");setStatus("Transcript saved as a note.");});}
  function point(e:React.PointerEvent<HTMLCanvasElement>){const r=e.currentTarget.getBoundingClientRect();return{x:(e.clientX-r.left)*e.currentTarget.width/r.width,y:(e.clientY-r.top)*e.currentTarget.height/r.height};}
  function drawStart(e:React.PointerEvent<HTMLCanvasElement>){drawing.current=true;e.currentTarget.setPointerCapture(e.pointerId);const p=point(e);const c=canvasRef.current!.getContext("2d")!;c.beginPath();c.moveTo(p.x,p.y);}
  function drawMove(e:React.PointerEvent<HTMLCanvasElement>){if(!drawing.current)return;const p=point(e);const c=canvasRef.current!.getContext("2d")!;c.lineTo(p.x,p.y);c.stroke();}
  function downloadSketch(){const a=document.createElement("a");a.download="notedesk-sketch.png";a.href=canvasRef.current!.toDataURL("image/png");a.click();}
  async function doBackup(){
    setBusy(true);try{await backupToDrive();setStatus("Backup completed in Google Drive.");}catch(e:any){setStatus(e.message||"Backup failed.");}finally{setBusy(false);}
  }
  async function connectDrive(){try{setBusy(true);await connectGoogleDrive(driveClient);setStatus("Google Drive connected for this session.");}catch(e:any){setStatus(e.message);}finally{setBusy(false);}}
  function exportData(){Promise.all([db.notes.toArray(),db.tasks.toArray(),db.reminders.toArray()]).then(data=>{const blob=new Blob([JSON.stringify({notes:data[0],tasks:data[1],reminders:data[2],exportedAt:new Date().toISOString()},null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="notedesk-export.json";a.click();});}

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu?"open":""}`}>
      <div className="brand"><div className="brand-mark">N</div><div><strong>NoteDesk</strong><small>PERSONAL WORKSPACE</small></div><button className="mobile-close icon-btn" onClick={()=>setMobileMenu(false)}><X size={18}/></button></div>
      <button className="new-note" onClick={createNote}><Plus size={18}/> New note</button>
      <div className="nav-label">WORKSPACE</div>
      {pages.map(p=><button key={p.id} className={`nav-item ${page===p.id?"active":""}`} onClick={()=>{setPage(p.id);setMobileMenu(false);}}><p.icon size={18}/>{p.label}{p.id==="notes"&&<span>{notes.filter(n=>!n.archived).length}</span>}</button>)}
      <div className="sidebar-bottom"><div className="storage-indicator"><span className="online-dot"/> Stored locally <small>Sync when connected</small></div><button className="nav-item" onClick={()=>setPage("settings")}><Cloud size={18}/> Backup & settings</button></div>
    </aside>
    {mobileMenu&&<div className="scrim" onClick={()=>setMobileMenu(false)}/>}
    <main className="main">
      <header className="topbar"><button className="icon-btn menu-btn" onClick={()=>setMobileMenu(true)}><Menu/></button><div className="crumb">Workspace <span>/</span> {page==="settings"?"Settings":pages.find(p=>p.id===page)?.label}</div><div className="top-actions"><button className="icon-btn" title="Toggle theme" onClick={()=>setDark(!dark)}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button>{installPrompt&&<button className="install-btn" onClick={async()=>{installPrompt.prompt();setInstallPrompt(null);}}>Install app</button>}</div></header>
      <div className="content">
        {page==="notes"&&<><div className="page-heading"><div><div className="eyebrow">YOUR THOUGHTS, IN ONE PLACE</div><h1>Notes</h1><p>Capture an idea before it disappears.</p></div><button className="primary-btn" onClick={createNote}><Plus size={17}/> Create note</button></div>
          <div className="notes-layout"><section className="note-list-panel"><div className="searchbox"><Search size={17}/><input placeholder="Search notes..." value={query} onChange={e=>setQuery(e.target.value)}/></div>
            {filtered.map(n=><button key={n.id} className={`note-row ${selected===n.id?"chosen":""}`} onClick={()=>setSelected(n.id!)}><div className="note-row-top"><strong>{n.title||"Untitled note"}</strong>{n.pinned&&<span>PINNED</span>}</div><p>{n.body.replace(/<[^>]*>/g,"").slice(0,90)||"No additional text"}</p><small>{new Date(n.updatedAt).toLocaleDateString()}</small></button>)}
            {!filtered.length&&<div className="empty">No notes yet. Create your first note.</div>}
          </section><section className="editor-panel">{activeNote?<><div className="editor-tools"><span>Autosaved locally</span><div><button className="text-btn" onClick={()=>updateNote({pinned:!activeNote.pinned})}>{activeNote.pinned?"Unpin":"Pin"}</button><button className="icon-btn danger" onClick={async()=>{await db.notes.delete(selected!);setSelected(null);refresh();}}><Trash2 size={17}/></button></div></div><input className="title-input" value={activeNote.title} onChange={e=>updateNote({title:e.target.value})} placeholder="Note title"/><div className="format-hint">Write freely · Use plain text and Markdown-style checklists</div><textarea className="note-body" value={activeNote.body} onChange={e=>updateNote({body:e.target.value})} placeholder={"Start writing...\n\n- Add an idea\n- Plan something\n- Remember a detail"} /></>:<div className="editor-empty"><BookOpen size={32}/><h3>Select a note</h3><p>Choose a note from the list or create a new one.</p><button className="primary-btn" onClick={createNote}>Create a note</button></div>}</section></div>
        </>}
        {page==="tasks"&&<><div className="page-heading"><div><div className="eyebrow">MAKE PROGRESS</div><h1>Tasks & reminders</h1><p>Small actions, clearly organised.</p></div></div><section className="panel"><h2>Task list</h2><form className="inline-form" onSubmit={e=>{e.preventDefault();addTask();}}><input value={taskText} onChange={e=>setTaskText(e.target.value)} placeholder="Add a task..." /><button className="primary-btn"><Plus size={17}/> Add</button></form>{tasks.map(t=><div className="task-row" key={t.id}><input type="checkbox" checked={t.done} onChange={async e=>{await db.tasks.update(t.id!,{done:e.target.checked});refresh();}}/><span className={t.done?"done":""}>{t.text}</span><button className="icon-btn danger" onClick={async()=>{await db.tasks.delete(t.id!);refresh();}}><Trash2 size={16}/></button></div>)}</section>
          <section className="panel"><h2>Reminders</h2><form className="reminder-form" onSubmit={e=>{e.preventDefault();addReminder();}}><input value={reminderTitle} onChange={e=>setReminderTitle(e.target.value)} placeholder="Reminder title"/><input type="datetime-local" value={reminderAt} onChange={e=>setReminderAt(e.target.value)}/><button className="primary-btn"><Plus size={17}/> Set reminder</button></form>{reminders.map(r=><div className="reminder-row" key={r.id}><div><strong>{r.title}</strong><small>{new Date(r.at).toLocaleString()}</small></div><span className={r.notified?"muted":"upcoming"}>{r.notified?"Notified":"Upcoming"}</span></div>)}</section></>}
        {page==="voice"&&<><div className="page-heading"><div><div className="eyebrow">SPEAK YOUR THOUGHTS</div><h1>Voice notes</h1><p>Record audio and capture a live transcript where supported.</p></div></div><section className="panel voice-panel"><div className={`mic-orb ${recording?"recording":""}`}><Mic size={34}/></div><h2>{recording?"Recording in progress":"Ready when you are"}</h2><p className="muted">Microphone permission is required. Speech recognition depends on browser support and language availability.</p><button className={recording?"stop-btn":"primary-btn"} onClick={recording?stopRecording:startRecording}>{recording?"Stop recording":"Start recording"}</button>{audioUrl&&<div className="audio-result"><audio controls src={audioUrl}/></div>}<div className="transcript-box"><div className="section-title">LIVE TRANSCRIPTION</div><textarea value={transcript} onChange={e=>setTranscript(e.target.value)} placeholder="Your recognised speech will appear here. You can also edit this text..."/><button className="secondary-btn" onClick={saveTranscriptAsNote} disabled={!transcript.trim()}>Save transcript as note</button></div></section></>}
        {page==="sketch"&&<><div className="page-heading"><div><div className="eyebrow">THINK VISUALLY</div><h1>Sketchpad</h1><p>Quick diagrams, rough ideas and visual notes.</p></div><button className="secondary-btn" onClick={downloadSketch}><Download size={16}/> Save PNG</button></div><section className="panel"><div className="canvas-tools"><span>Pen · Purple ink</span><button className="text-btn" onClick={()=>{const c=canvasRef.current!;c.getContext("2d")!.clearRect(0,0,c.width,c.height);}}>Clear canvas</button></div><canvas ref={canvasRef} width={1200} height={650} onPointerDown={drawStart} onPointerMove={drawMove} onPointerUp={()=>drawing.current=false} onPointerCancel={()=>drawing.current=false}/><p className="muted tiny">Use your finger, stylus or mouse. Export your sketch as a PNG.</p></section></>}
        {page==="calendar"&&<><div className="page-heading"><div><div className="eyebrow">SEE WHAT'S AHEAD</div><h1>Calendar</h1><p>{new Date().toLocaleDateString(undefined,{weekday:"long",year:"numeric",month:"long",day:"numeric"})}</p></div></div><section className="panel"><h2>Upcoming reminders</h2>{reminders.filter(r=>new Date(r.at).getTime()>=Date.now()).map(r=><div className="reminder-row" key={r.id}><div><strong>{r.title}</strong><small>{new Date(r.at).toLocaleString()}</small></div><span className="upcoming">Upcoming</span></div>)}{!reminders.some(r=>new Date(r.at).getTime()>=Date.now())&&<div className="empty">No upcoming reminders. Add one in Tasks & reminders.</div>}</section><section className="panel calendar-month"><h2>{new Date().toLocaleDateString(undefined,{month:"long",year:"numeric"})}</h2><div className="calendar-grid">{["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d=><b key={d}>{d}</b>)}{Array.from({length:new Date(new Date().getFullYear(),new Date().getMonth(),1).getDay()},(_,i)=><span key={"blank"+i}/>)}{Array.from({length:new Date(new Date().getFullYear(),new Date().getMonth()+1,0).getDate()},(_,i)=><span className={i+1===new Date().getDate()?"today":""} key={i}>{i+1}</span>)}</div></section></>}

        {page==="focus"&&<><div className="page-heading"><div><div className="eyebrow">MAKE SPACE FOR DEEP WORK</div><h1>Focus & world clock</h1><p>Stay on task, track time and keep an eye on other time zones.</p></div></div>
          <div className="focus-grid">
            <section className="panel focus-card"><div className="focus-card-head"><div><div className="section-title">FOCUS TIMER</div><h2>Deep work session</h2></div><span className="focus-pill">Pomodoro</span></div>
              <div className="timer-face"><div className="timer-ring"><strong>{String(Math.floor(focusRemaining/60)).padStart(2,"0")}:{String(focusRemaining%60).padStart(2,"0")}</strong><small>{focusRunning?"FOCUS IN PROGRESS":focusRemaining===0?"SESSION COMPLETE":"READY TO FOCUS"}</small></div></div>
              <div className="preset-row">{[15,25,45,60].map(m=><button key={m} className={`preset ${focusDuration===m?"selected":""}`} onClick={()=>{setFocusDuration(m);setFocusRemaining(m*60);setFocusRunning(false);}}>{m} min</button>)}</div>
              <div className="timer-actions"><button className="primary-btn" onClick={()=>{if(focusRemaining===0){setFocusRemaining(focusDuration*60);setFocusRunning(true);}else{setFocusRunning(!focusRunning);}}}>{focusRunning?<Pause size={17}/>:<Play size={17}/>} {focusRunning?"Pause":"Start focus"}</button><button className="secondary-btn" onClick={()=>{setFocusRunning(false);setFocusRemaining(focusDuration*60);}}><RotateCcw size={16}/> Reset</button></div>
              <p className="tiny muted center-note">Choose a session length, then start. Keep this tab open for the timer to run.</p>
            </section>
            <section className="panel focus-card"><div className="section-title">STOPWATCH</div><h2>Track elapsed time</h2><div className="stopwatch-display">{String(Math.floor(stopwatchSeconds/3600)).padStart(2,"0")}:{String(Math.floor((stopwatchSeconds%3600)/60)).padStart(2,"0")}:{String(stopwatchSeconds%60).padStart(2,"0")}</div><div className="timer-actions"><button className="primary-btn" onClick={()=>setStopwatchRunning(!stopwatchRunning)}>{stopwatchRunning?<Pause size={17}/>:<Play size={17}/>} {stopwatchRunning?"Pause":"Start"}</button><button className="secondary-btn" onClick={()=>{setStopwatchRunning(false);setStopwatchSeconds(0);}}><RotateCcw size={16}/> Reset</button></div><p className="tiny muted center-note">Stopwatch continues while you navigate within the app.</p></section>
          </div>
          <section className="panel world-clock-panel"><div className="world-clock-heading"><div><div className="section-title">WORLD CLOCK</div><h2>Time around the world</h2></div><Globe size={20}/></div><div className="world-clock-grid">
            {[{city:"Lahore",country:"Pakistan",zone:"Asia/Karachi"},{city:"London",country:"United Kingdom",zone:"Europe/London"},{city:"Dubai",country:"UAE",zone:"Asia/Dubai"},{city:"New York",country:"United States",zone:"America/New_York"},{city:"Toronto",country:"Canada",zone:"America/Toronto"},{city:"Tokyo",country:"Japan",zone:"Asia/Tokyo"}].map(c=><div className="world-clock" key={c.zone}><span>{c.city}</span><strong>{new Intl.DateTimeFormat("en-GB",{timeZone:c.zone,hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false}).format(clockTick)}</strong><small>{c.country} · {new Intl.DateTimeFormat("en",{timeZone:c.zone,weekday:"short",day:"numeric",month:"short"}).format(clockTick)}</small></div>)}
          </div></section>
        </>}
        {page==="settings"&&<><div className="page-heading"><div><div className="eyebrow">YOUR DATA, YOUR CONTROL</div><h1>Backup & settings</h1><p>Local-first storage with optional Google Drive backup.</p></div></div><section className="panel"><h2><Cloud size={19}/> Google Drive backup</h2><p className="muted">Connect your Google account to create or update a private JSON backup file in your Drive. Your notes remain on this device unless you restore them separately.</p><label className="field-label">Google OAuth Client ID</label><input className="wide-input" value={driveClient} onChange={e=>setDriveClient(e.target.value)} placeholder="Your Google Web OAuth client ID"/><div className="button-row"><button className="secondary-btn" disabled={busy||!driveClient} onClick={connectDrive}>Connect Google Drive</button><button className="primary-btn" disabled={busy} onClick={doBackup}><Cloud size={16}/>{busy?"Working...":"Back up now"}</button></div><p className="tiny muted">For setup instructions, see README.md. Automatic scheduled backup and restore are not enabled in this initial build.</p></section><section className="panel"><h2>Appearance</h2><div className="setting-row"><div><strong>Colour theme</strong><small>Switch between dark and light mode.</small></div><button className="secondary-btn" onClick={()=>setDark(!dark)}>{dark?"Dark mode":"Light mode"} · Change</button></div></section><section className="panel"><h2>Export your data</h2><p className="muted">Download a portable JSON copy of your notes, tasks and reminders.</p><button className="secondary-btn" onClick={exportData}><Download size={16}/> Export all data</button></section></>}
      </div>
      <footer className="statusbar"><span><i/> {status}</span><span>NoteDesk · Private by design</span></footer>
    </main>
  </div>;
}
