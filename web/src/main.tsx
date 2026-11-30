import { createRoot } from "react-dom/client";
import { House, Layers, PanelsTopLeft, ChartNoAxesColumnIncreasing, Settings, CircleUserRound, MessageSquare, ChevronRight, Clock3, Play } from "lucide-react";
import deckImage from "../../assets/deck.png";
import "./styles.css";

const navigation = [
  { name: "Home", icon: House }, { name: "Study", icon: Layers },
  { name: "Decks", icon: PanelsTopLeft }, { name: "Progress", icon: ChartNoAxesColumnIncreasing }
];
const shortcuts = [
  { title: "Speaking", description: "Practice conversation", icon: MessageSquare },
  { title: "Grammar Drills", description: "Build your understanding", icon: Layers },
  { title: "Progress", description: "Track your learning", icon: ChartNoAxesColumnIncreasing }
];
const activity = [["Studied 50 cards", "Today"], ["Studied 32 cards", "Yesterday"], ["Added 12 new words", "Jan 14"]];

function Header() {
  return <header><div className="brand"><span lang="ja">学</span>Language Drill</div>
    <nav aria-label="Main">{navigation.map(({name, icon: Icon}, i) =>
      <button key={name} aria-current={i === 0 ? "page" : undefined} aria-disabled={i !== 0}><Icon/>{name}</button>)}</nav>
    <div className="account"><button aria-disabled="true" aria-label="Settings"><Settings/></button><button aria-disabled="true" aria-label="Profile"><CircleUserRound/></button></div>
  </header>;
}

function StudyCards() {
  return <><button className="continue surface" aria-disabled="true"><span className="cards" aria-hidden="true"><i/></span>
    <span><strong>Continue Studying</strong><small>Core 2000　·　45 Reviews</small></span><span className="play"><Play fill="currentColor"/></span></button>
    <div className="shortcuts">{shortcuts.map(({title, description, icon: Icon}) =>
      <button className="shortcut surface" aria-disabled="true" key={title}><Icon size={36}/><strong>{title}</strong><small>{description}</small><ChevronRight className="arrow"/></button>)}</div></>;
}

function RecentActivity() {
  return <section className="activity"><h2><Clock3/>Recent Activity</h2><ul>{activity.map(([label,date]) =>
    <li key={date}>{label}<span>{date}</span></li>)}</ul></section>;
}

function Overview() {
  return <aside><h2>Weekly Overview</h2><div className="stat"><b>3 hours 42 min</b><em>Time Spent Studying</em></div>
    <div className="stat words"><b>35</b><em>words learned</em></div>
    <section className="deck"><h2>Current Deck</h2><button aria-disabled="true"><img src={deckImage} alt=""/><span><strong>Core 2000</strong><small>2,000 words</small></span><ChevronRight/></button></section></aside>;
}

function Dashboard() {
  return <><Header/><main><div className="primary"><div className="welcome"><h1 lang="ja">おかえりなさい</h1><p>Welcome back.</p></div>
    <StudyCards/><RecentActivity/></div><Overview/></main></>;
}

createRoot(document.getElementById("root")!).render(<Dashboard/>);

