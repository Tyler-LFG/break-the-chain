import { useEffect, useState, useSyncExternalStore } from "react";
import { copies, type Copy, type Lang } from "./copy.ts";
import { Game, type News } from "./game.ts";
import { enable, play } from "./sound.ts";
import { Stage } from "./stage.tsx";

const REPO = "https://github.com/Tyler-LFG/break-the-chain";
const VAULT = "https://github.com/Tyler-LFG/session-key-vault";
const firstLang = (): Lang => {
  const asked = new URLSearchParams(location.search).get("lang") ?? navigator.language;
  return asked.startsWith("zh") ? "zh" : "en";
};

const tell = ({ what, blocks, next }: News, { news }: Copy, gap: string) =>
  what === "pulled" ? news.pulled(blocks) + gap + news.next[next]
  : what === "pulledOther" ? news.pulledOther(blocks)
  : what === "overtaken" ? news.overtaken(blocks)
  : news[what];

export function App() {
  const [game] = useState(() => new Game());
  const [lang, setLang] = useState(firstLang);
  const [sound, setSound] = useState(false);
  const view = useSyncExternalStore(game.subscribe, game.getView);
  const copy = copies[lang];
  const wrongBy = view.counted - view.balance;

  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.title = copy.title.join(lang === "zh" ? "" : " ");
  }, [lang, copy]);
  useEffect(() => {
    game.onSound = sound ? play : () => {};
  }, [game, sound]);

  return (
    <>
      <main className="toy">
        <h1>
          {copy.title.map((line) => <span key={line}>{line}{lang === "en" ? " " : ""}</span>)}
        </h1>
        <Stage game={game} copy={copy} />
        <div className="panel">
          <p className="lead">{copy.lead}</p>

          <section aria-labelledby="ledgers">
            <h2 id="ledgers">{copy.ledgers}</h2>
            <dl>
              <div>
                <dt>{copy.counting}</dt>
                <dd data-testid="counted">${view.counted}</dd>
                <dd className={wrongBy ? "verdict wrong" : "verdict"}>{wrongBy ? copy.wrongBy(wrongBy) : copy.right}</dd>
              </div>
              <div>
                <dt>{copy.summing}</dt>
                <dd data-testid="balance">${view.balance}</dd>
                <dd className="verdict">{copy.right}</dd>
              </div>
            </dl>
            <p className="note">
              {view.lead !== null ? (view.lead ? copy.race.ahead : copy.race.tie)
                : view.deepest ? copy.broke(view.deepest)
                : copy.noBreak}
            </p>
          </section>

          <div className="buttons">
            <button
              className="primary"
              onClick={() => game.sendPayment()}
              disabled={view.yours.state === "waiting" || view.yours.state === "mined"}
            >
              {copy.send}
            </button>
            <button onClick={() => game.breakOff(1 + Math.floor(Math.random() * 3))}>{copy.breakIt}</button>
            <button onClick={() => game.fork()} disabled={!view.canFork}>{copy.fork}</button>
          </div>
          <p className="yours">
            {view.yours.state === "mined" ? copy.yours.mined(view.yours.confirmations)
              : view.yours.state === "none" ? null
              : copy.yours[view.yours.state]}
          </p>
          <p className="settings">
            <button
              className="link"
              onClick={() => {
                if (!sound) enable();
                setSound(!sound);
              }}
            >
              {sound ? copy.sound.on : copy.sound.off}
            </button>
            <button className="link" lang={lang === "zh" ? "en" : "zh-CN"} onClick={() => setLang(lang === "zh" ? "en" : "zh")}>
              {copy.other}
            </button>
          </p>
          {/* The region itself has to stay in the page. Screen readers announce what appears inside it. */}
          <p className="unseen" role="status">
            {view.news && <span key={view.news.id}>{tell(view.news, copy, lang === "en" ? " " : "")}</span>}
          </p>
        </div>
      </main>

      <div className="story">
        <section>
          <h2>{copy.why}</h2>
          {copy.whyText.map((text) => <p key={text}>{text}</p>)}
        </section>
        <section>
          <h2>{copy.twoLedgers}</h2>
          {copy.twoLedgersText.map((text) => <p key={text}>{text}</p>)}
        </section>
        <footer>
          <p>
            {copy.more[0]}{lang === "en" ? " " : ""}<a href={VAULT}>{copy.more[1]}</a>{copy.more[2]}
          </p>
          <p><a href={REPO}>{copy.source}</a></p>
        </footer>
      </div>
    </>
  );
}
