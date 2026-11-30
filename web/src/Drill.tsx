import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { ArrowRight, Check, Eye, Layers, Lightbulb, Turtle, Volume2, X } from "lucide-react";
import { examples, type DrillExample } from "./drillExamples";
import "./drill.css";

function Breakdown({ example, close }: { example: DrillExample; close: () => void }) {
  return <div className="breakdown-content">
    <div className="breakdown-header">
      <button className="close-sheet" onClick={close} aria-label="Close breakdown"><X/></button>
      <p lang="ja" className="breakdown-reference">{example.question.referenceJa}</p>
    </div>
    <dl>{example.breakdown.map(({phrase, meaning, explanation}) => <div key={phrase}>
      <dt lang="ja">{phrase}</dt>
      <dd>{meaning}{explanation && <p className="explanation">
        {explanation.map((part, index) => typeof part === "string" ? part :
          <span className="grammar-term" lang="ja" key={index}>{part.grammar}</span>)}
      </p>}</dd>
    </div>)}</dl></div>;
}

type State = "question" | "submitted" | "revealed";
interface WorksheetProps {
  example: DrillExample;
  state: State;
  answer: (state: State) => void;
  advance: () => void;
  toggle: () => void;
  open: boolean;
  busy: boolean;
  last: boolean;
}

function Worksheet({example, state, answer, advance, toggle, open, busy, last}: WorksheetProps) {
  const [value, setValue] = useState("");
  const [hint, setHint] = useState(false);
  const present = useIsPresent();
  const input = useRef<HTMLTextAreaElement>(null);
  const done = state !== "question";
  const reduced = useReducedMotion();
  const finish = done && last;
  function submit() {
    if (!value.trim()) { input.current?.focus(); return; }
    answer("submitted");
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (!present || busy || open || event.isComposing || event.keyCode === 229 || event.repeat || event.defaultPrevented) return;
      if (event.key === "Enter" && event.target === input.current && !event.shiftKey && !done) {
        event.preventDefault(); submit();
      } else if (event.target instanceof HTMLTextAreaElement && !done || event.ctrlKey || event.altKey || event.metaKey) return;
      else if (event.key.toLowerCase() === "h" && !done) setHint(true);
      else if (event.key.toLowerCase() === "r" && !done) answer("revealed");
      else if (event.key.toLowerCase() === "b" && done) toggle();
      else if (event.key === "ArrowRight" && done) { event.preventDefault(); advance(); }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return <article className={'worksheet ' + state}>
    <div className="sheet-content"><h1>{example.question.english}</h1>
      <div className="response"><textarea ref={input} aria-label="Japanese translation" lang="ja" rows={1}
        placeholder="日本語で入力..." value={value} readOnly={done} onChange={e => setValue(e.target.value)}/>
        {done && (state === "submitted" ? <Check/> : <Eye/>)}</div>
      {!done ? <><small className="attempts">3 attempts remaining</small>{hint && <p role="status">{example.hint}</p>}</> :
        <motion.div initial={{opacity:0}} animate={{opacity:1}} transition={{duration:reduced ? 0 : .24}}>
          <p className="feedback" role="status">{state === "submitted" ? example.grade.feedback : "Answer revealed."}</p>
          <div className="reference"><small>Reference</small><p lang="ja">{example.question.referenceJa}</p></div>
          <div className="audio"><button disabled><Volume2/>Audio</button><button disabled><Turtle/>Slow Audio</button></div>
        </motion.div>}
    </div>
    <div className="sheet-actions">{done ? <button aria-haspopup="dialog" aria-expanded={open} onClick={toggle}><Layers/>Breakdown</button> :
      <><button onClick={() => setHint(!hint)} aria-expanded={hint}><Lightbulb/>Hint</button><button onClick={() => answer("revealed")}><Eye/>Reveal Answer</button></>}
      <button className="action" onClick={done ? advance : submit}>{finish ? "Finish" : done ? "Continue" : "Submit"}{!finish && <ArrowRight/>}</button></div>
  </article>;
}

function Summary({ history }: { history: State[] }) {
  const submitted = history.filter(result => result === "submitted").length;
  return <article className="worksheet breakdown drill-summary" aria-labelledby="summary-title">
    <div className="sheet-content"><h1 id="summary-title">Session summary</h1>
      <p>{history.length} drills completed · {submitted} submitted · {history.length - submitted} revealed</p>
      <dl>{examples.map(({ question }, i) => <div key={question.english}>
        <dt lang="ja">{question.referenceJa}</dt><dd>{question.english}</dd>
        <dd className="explanation">{history[i] === "submitted" ? "Submitted" : "Revealed"}</dd>
      </div>)}</dl>
    </div>
    <div className="sheet-actions"><button className="action" onClick={() => { location.hash = ""; }}>Return home</button></div>
  </article>;
}

export function Drill() {
  const [index, setIndex] = useState(0);
  const [state, setState] = useState<State>("question");
  const [history, setHistory] = useState<State[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const reduced = useReducedMotion();
  const complete = index === examples.length;
  const last = index === examples.length - 1;
  const example = examples[index];
  const done = state !== "question";
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  function advance() {
    if (locked.current || open || !done) return;
    locked.current = true;
    setBusy(true);
    setHistory([...history, state]);
    setIndex(index + 1);
    setState("question");
  }
  return <><main className="drill-workspace">
    {!complete && <div className="session-progress" aria-label={`Exercise ${index+1} of ${examples.length}`}>{index+1}/{examples.length}
      <div>{examples.map((_, i) => <i key={i} className={i === index ? "current" : history[i]}/>)}</div></div>}
    <div className="worksheet-slot" inert={busy}>
      <AnimatePresence initial={false}>
        <motion.div className="moving-sheet" key={index}
          initial={{ x: reduced ? "0%" : "44%", rotate: reduced ? 0 : 1, opacity: 0 }}
          animate="active" variants={{ active: { x: "0%", rotate: 0, opacity: 1 } }}
          exit={{ x: reduced ? "0%" : "-44%", rotate: reduced ? 0 : -0.45, opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.58, ease: [0.42, 0, 0.25, 1] }}
          onAnimationComplete={target => {
            if (target === "active") {
              locked.current = false;
              setBusy(false);
            }
          }}>
          {complete ? <Summary history={history}/> : <Worksheet last={last} example={example} state={state} answer={setState} advance={advance} toggle={() => setOpen(!open)} open={open} busy={busy}/>}
        </motion.div></AnimatePresence>
    </div>
    <dialog ref={dialog} className="breakdown breakdown-modal" aria-label="Sentence breakdown"
      onCancel={event => { event.preventDefault(); setOpen(false); }}
      onKeyDown={event => {
        if (event.key.toLowerCase() === "b" && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        }
      }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) setOpen(false);
      }}>
      {!complete && <Breakdown example={example} close={() => setOpen(false)}/>}</dialog>
  </main><footer className="drill-footer">{(complete ? [] : done ? [["B","Breakdown"],["→",last ? "Finish" : "Continue"]] : [["Enter","Submit"],["H","Hint"],["R","Reveal answer"]]).map(([key,label]) =>
    <span key={key}><kbd>{key}</kbd>{label}</span>)}</footer></>;
}
