import React, { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

const EMPEROR_IMG = "/card-emperor.jpg";
const CITIZEN_IMG = "/card-citizen.jpg";
const SLAVE_IMG = "/card-slave.jpg";
const BACK_IMG = "/card-back.jpg";
const BGM_SRC = "/bgm.mp3";

const IMG_OF = { 皇帝: EMPEROR_IMG, 市民: CITIZEN_IMG, 奴隷: SLAVE_IMG };
const BEATS = { 皇帝: "市民", 市民: "奴隷", 奴隷: "皇帝" };

// 6ゲームの陣営割り当て：前半3戦はp1が皇帝側、後半3戦はp1が奴隷側
const SIDE_ORDER_P1 = ["皇帝", "皇帝", "皇帝", "奴隷", "奴隷", "奴隷"];

const ROOM_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 紛らわしい文字(0/O,1/I)を除外
function genRoomCode(len = 6) {
  let s = "";
  for (let i = 0; i < len; i++) s += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  return s;
}

function makeHand(gameIndex, who) {
  const mk = (suffix, type) => ({ id: `${gameIndex}-${who}-${suffix}`, type });
  return [
    mk("c0", "citizen"),
    mk("c1", "citizen"),
    mk("c2", "citizen"),
    mk("c3", "citizen"),
    mk("s", "special"),
  ];
}

function identityOf(side, cardType) {
  return cardType === "citizen" ? "市民" : side;
}

function sideOf(role, gameIndex) {
  const p1side = SIDE_ORDER_P1[gameIndex - 1];
  if (role === "p1") return p1side;
  return p1side === "皇帝" ? "奴隷" : "皇帝";
}

const initialGameState = () => ({
  p1Name: "",
  p2Name: null,
  started: false,
  matchOver: false,
  gameIndex: 1,
  hands: { p1: [], p2: [] },
  committed: { p1: false, p2: false },
  plays: { p1: null, p2: null },
  revealed: false,
  scores: { p1: 0, p2: 0 },
  lastResult: "",
});

function TriRelation() {
  const Row = ({ a, b }) => (
    <div className="flex items-center gap-1.5">
      <div className="flex flex-col items-center">
        <img src={IMG_OF[a]} className="w-8 h-11 object-cover rounded border border-stone-500" />
        <span className="text-[10px] text-stone-400">{a}</span>
      </div>
      <span className="text-amber-400 text-sm">▶</span>
      <div className="flex flex-col items-center">
        <img src={IMG_OF[b]} className="w-8 h-11 object-cover rounded border border-stone-500" />
        <span className="text-[10px] text-stone-400">{b}</span>
      </div>
    </div>
  );
  return (
    <div className="bg-stone-800/60 rounded-lg px-3 py-2 flex items-center justify-center gap-4 flex-wrap">
      <Row a="皇帝" b="市民" />
      <Row a="市民" b="奴隷" />
      <Row a="奴隷" b="皇帝" />
    </div>
  );
}

function FlipCard({ frontImg, flipped, label, sublabel }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="w-32 h-48 sm:w-36 sm:h-52 relative" style={{ perspective: "1000px" }}>
        <div
          className="w-full h-full relative transition-transform duration-700"
          style={{
            transformStyle: "preserve-3d",
            transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)",
          }}
        >
          <img
            src={BACK_IMG}
            alt="card back"
            className="absolute inset-0 w-full h-full object-cover rounded-lg shadow-lg border border-black/30"
            style={{ backfaceVisibility: "hidden" }}
          />
          <img
            src={frontImg || BACK_IMG}
            alt="card front"
            className="absolute inset-0 w-full h-full object-cover rounded-lg shadow-lg border border-black/30"
            style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
          />
        </div>
      </div>
      {label && (
        <div className="text-center">
          <div className="text-sm font-bold text-stone-200">{label}</div>
          {sublabel && <div className="text-xs text-stone-400">{sublabel}</div>}
        </div>
      )}
    </div>
  );
}

function BgmToggle() {
  const [on, setOn] = useState(false);
  const audioRef = useRef(null);
  const toggle = () => {
    if (!audioRef.current) return;
    if (on) {
      audioRef.current.pause();
      setOn(false);
    } else {
      audioRef.current.play().catch(() => {});
      setOn(true);
    }
  };
  return (
    <>
      <button
        onClick={toggle}
        className="fixed bottom-3 left-3 z-50 text-xs bg-stone-800/80 border border-stone-600 text-stone-200 rounded-full px-3 py-1 shadow"
      >
        {on ? "🔊 BGM停止" : "🎵 BGM再生"}
      </button>
      <audio ref={audioRef} src={BGM_SRC} loop />
    </>
  );
}

export default function App() {
  const [role, setRole] = useState(null); // 'p1' | 'p2'
  const [roomCode, setRoomCode] = useState(null);
  const [game, setGame] = useState(null); // 部屋のstate（サーバー上のjsonbと同期）
  const [loadErr, setLoadErr] = useState("");

  // ローカルのみのUI状態
  const [nameDraft, setNameDraft] = useState("");
  const [joinCodeDraft, setJoinCodeDraft] = useState("");
  const [view, setView] = useState("landing"); // landing | creating | joining
  const [rulesAcked, setRulesAcked] = useState(false);
  const [p2Ready, setP2Ready] = useState(false);
  const [introSeenFor, setIntroSeenFor] = useState(0); // このgameIndexまで挨拶画面を見た
  const [selectedId, setSelectedId] = useState(null);

  const resolvingRef = useRef(false);
  const startingRef = useRef(false);
  const channelRef = useRef(null);

  // 前回のセッションを復元
  useEffect(() => {
    const saved = localStorage.getItem("emperorGameSession");
    if (saved) {
      try {
        const { role: r, roomCode: rc } = JSON.parse(saved);
        if (r && rc) {
          setRole(r);
          setRoomCode(rc);
        }
      } catch {}
    }
  }, []);

  // roomCode確定後、購読開始
  useEffect(() => {
    if (!roomCode) return;

    let active = true;
    const fetchRoom = async () => {
      const { data, error } = await supabase.from("rooms").select("state").eq("room_code", roomCode).single();
      if (!active) return;
      if (error || !data) {
        setLoadErr("ルームが見つかりませんでした。コードをご確認ください。");
        return;
      }
      setGame(data.state);
    };
    fetchRoom();

    const chName = `room-${roomCode}-${Math.random().toString(36).slice(2, 8)}`;
    const ch = supabase
      .channel(chName)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "rooms", filter: `room_code=eq.${roomCode}` },
        (payload) => {
          setGame(payload.new.state);
        }
      )
      .subscribe();
    channelRef.current = ch;

    return () => {
      active = false;
      supabase.removeChannel(ch);
    };
  }, [roomCode]);

  const persistSession = (r, rc) => {
    localStorage.setItem("emperorGameSession", JSON.stringify({ role: r, roomCode: rc }));
  };

  const writeState = async (updater) => {
    // 常に最新のstateに対してupdaterを適用してから書き込む
    const { data, error } = await supabase.from("rooms").select("state").eq("room_code", roomCode).single();
    if (error || !data) return;
    const next = updater(data.state);
    await supabase.from("rooms").update({ state: next }).eq("room_code", roomCode);
  };

  const handleCreateRoom = async () => {
    const name = nameDraft.trim() || "プレイヤー1";
    const code = genRoomCode();
    const st = { ...initialGameState(), p1Name: name };
    const { error } = await supabase.from("rooms").insert({ room_code: code, state: st });
    if (error) {
      setLoadErr("ルーム作成に失敗しました。Supabaseの接続設定をご確認ください。");
      return;
    }
    setRole("p1");
    setRoomCode(code);
    persistSession("p1", code);
  };

  const handleJoinRoom = async () => {
    const name = nameDraft.trim() || "プレイヤー2";
    const code = joinCodeDraft.trim().toUpperCase();
    if (!code) return;
    const { data, error } = await supabase.from("rooms").select("state").eq("room_code", code).single();
    if (error || !data) {
      setLoadErr("ルームが見つかりませんでした。コードをご確認ください。");
      return;
    }
    if (data.state.p2Name) {
      setLoadErr("このルームはすでに満員です。");
      return;
    }
    const next = { ...data.state, p2Name: name };
    await supabase.from("rooms").update({ state: next }).eq("room_code", code);
    setRole("p2");
    setRoomCode(code);
    persistSession("p2", code);
  };

  // p1: p2が参加したら対局を初期化(rulesAcked && p2Readyで開始)
  const startMatch = async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    await writeState((s) => ({
      ...s,
      started: true,
      gameIndex: 1,
      hands: { p1: makeHand(1, "p1"), p2: makeHand(1, "p2") },
      committed: { p1: false, p2: false },
      plays: { p1: null, p2: null },
      revealed: false,
      lastResult: "",
    }));
  };

  const handleSelect = (id) => setSelectedId(id);

  const handleConfirm = async () => {
    if (!selectedId || !game) return;
    const myHand = game.hands[role];
    const card = myHand.find((c) => c.id === selectedId);
    if (!card) return;
    setSelectedId(null);
    await writeState((s) => ({
      ...s,
      hands: { ...s.hands, [role]: s.hands[role].filter((c) => c.id !== selectedId) },
      plays: { ...s.plays, [role]: card.type },
      committed: { ...s.committed, [role]: true },
    }));
  };

  // p1のみ：両者確定を検知して判定・進行を担当（サーバー役）
  useEffect(() => {
    if (role !== "p1" || !game || !game.started) return;
    if (!game.committed.p1 || !game.committed.p2) return;
    if (game.revealed) return;
    if (resolvingRef.current) return;
    resolvingRef.current = true;

    const p1Side = sideOf("p1", game.gameIndex);
    const p2Side = sideOf("p2", game.gameIndex);
    const p1Identity = identityOf(p1Side, game.plays.p1);
    const p2Identity = identityOf(p2Side, game.plays.p2);

    const run = async () => {
      if (p1Identity === p2Identity) {
        // ドロー：公開してから同じゲーム内で再戦
        await writeState((s) => ({ ...s, revealed: true, lastResult: "ドロー（市民 vs 市民）。再戦します。" }));
        await new Promise((r) => setTimeout(r, 1800));
        await writeState((s) => ({
          ...s,
          committed: { p1: false, p2: false },
          plays: { p1: null, p2: null },
          revealed: false,
          lastResult: "",
        }));
        resolvingRef.current = false;
        return;
      }

      const winnerIdentity = BEATS[p1Identity] === p2Identity ? p1Identity : p2Identity;
      const winnerRole = winnerIdentity === p1Side ? "p1" : "p2";
      const points = winnerIdentity === "奴隷" ? 5 : 1;
      const winnerName = winnerRole === "p1" ? game.p1Name : game.p2Name;

      await writeState((s) => ({
        ...s,
        revealed: true,
        scores: { ...s.scores, [winnerRole]: s.scores[winnerRole] + points },
        lastResult: `${winnerIdentity}側の勝利！ → ${winnerName} が ${points}点獲得`,
      }));
      await new Promise((r) => setTimeout(r, 2600));

      if (game.gameIndex >= 6) {
        await writeState((s) => ({ ...s, matchOver: true }));
        resolvingRef.current = false;
        return;
      }
      const nextIndex = game.gameIndex + 1;
      await writeState((s) => ({
        ...s,
        gameIndex: nextIndex,
        hands: { p1: makeHand(nextIndex, "p1"), p2: makeHand(nextIndex, "p2") },
        committed: { p1: false, p2: false },
        plays: { p1: null, p2: null },
        revealed: false,
        lastResult: "",
      }));
      resolvingRef.current = false;
    };
    run();
  }, [role, game]);

  const resetLocalSession = () => {
    localStorage.removeItem("emperorGameSession");
    setRole(null);
    setRoomCode(null);
    setGame(null);
    setView("landing");
    setNameDraft("");
    setJoinCodeDraft("");
    setRulesAcked(false);
    setP2Ready(false);
    setIntroSeenFor(0);
    setSelectedId(null);
  };

  // ------- 画面分岐 -------

  if (!roomCode) {
    return (
      <div className="min-h-screen bg-stone-900 flex items-center justify-center p-6">
        <div className="bg-stone-800 rounded-xl p-8 max-w-sm w-full shadow-2xl border border-stone-700">
          <h1 className="text-xl font-bold text-amber-400 mb-1 text-center">皇帝ゲーム</h1>
          <p className="text-stone-400 text-xs text-center mb-6">オンライン対戦（2人用）</p>

          {view === "landing" && (
            <div className="flex flex-col gap-3">
              <button
                onClick={() => {
                  setLoadErr("");
                  setView("creating");
                }}
                className="w-full bg-amber-600 hover:bg-amber-500 text-white font-bold py-3 rounded-lg transition"
              >
                ルームを作成する
              </button>
              <button
                onClick={() => {
                  setLoadErr("");
                  setView("joining");
                }}
                className="w-full bg-stone-700 hover:bg-stone-600 text-white font-bold py-3 rounded-lg transition"
              >
                ルームに参加する
              </button>
            </div>
          )}

          {view === "creating" && (
            <div className="flex flex-col gap-3">
              <label className="text-stone-300 text-sm">あなたの名前</label>
              <input
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="プレイヤー1"
                className="w-full px-3 py-2 rounded-lg bg-stone-900 border border-stone-600 text-stone-100 focus:outline-none focus:border-amber-500"
              />
              <button
                onClick={handleCreateRoom}
                className="w-full bg-amber-600 hover:bg-amber-500 text-white font-bold py-2 rounded-lg transition"
              >
                ルームを作成
              </button>
              <button onClick={() => setView("landing")} className="text-stone-400 text-xs underline">
                戻る
              </button>
            </div>
          )}

          {view === "joining" && (
            <div className="flex flex-col gap-3">
              <label className="text-stone-300 text-sm">あなたの名前</label>
              <input
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="プレイヤー2"
                className="w-full px-3 py-2 rounded-lg bg-stone-900 border border-stone-600 text-stone-100 focus:outline-none focus:border-amber-500"
              />
              <label className="text-stone-300 text-sm">ルームコード</label>
              <input
                value={joinCodeDraft}
                onChange={(e) => setJoinCodeDraft(e.target.value.toUpperCase())}
                placeholder="例：AB12CD"
                className="w-full px-3 py-2 rounded-lg bg-stone-900 border border-stone-600 text-stone-100 tracking-widest text-center focus:outline-none focus:border-amber-500"
              />
              <button
                onClick={handleJoinRoom}
                className="w-full bg-amber-600 hover:bg-amber-500 text-white font-bold py-2 rounded-lg transition"
              >
                参加する
              </button>
              <button onClick={() => setView("landing")} className="text-stone-400 text-xs underline">
                戻る
              </button>
            </div>
          )}

          {loadErr && <p className="text-red-400 text-xs mt-4 text-center">{loadErr}</p>}
        </div>
      </div>
    );
  }

  if (!game) {
    return (
      <div className="min-h-screen bg-stone-900 flex items-center justify-center p-6">
        <p className="text-stone-400">読み込み中…</p>
      </div>
    );
  }

  const myName = role === "p1" ? game.p1Name : game.p2Name;
  const oppName = role === "p1" ? game.p2Name : game.p1Name;

  // 相手の参加待ち
  if (!game.p2Name) {
    return (
      <div className="min-h-screen bg-stone-900 flex items-center justify-center p-6 text-center">
        <div className="max-w-sm w-full">
          <p className="text-stone-300 mb-3">相手の参加を待っています…</p>
          <div className="text-4xl font-black text-amber-400 tracking-widest mb-4">{roomCode}</div>
          <p className="text-stone-400 text-sm mb-6">
            このコードを相手に伝えてください（LINEなどで送るだけでOK）。相手が「ルームに参加する」からこのコードを入力すると自動的に始まります。
          </p>
          <button onClick={resetLocalSession} className="text-stone-500 text-xs underline">
            ルームを離れる
          </button>
        </div>
      </div>
    );
  }

  // ルール説明（ローカル表示、非同期でOK）
  if (!game.started) {
    if (role === "p1") {
      if (!rulesAcked) {
        return <RulesScreen onNext={() => setRulesAcked(true)} />;
      }
      return (
        <div className="min-h-screen bg-stone-900 flex items-center justify-center p-6 text-center">
          <div className="max-w-sm w-full">
            <p className="text-stone-300 mb-6">{game.p2Name} さんが参加しました。準備ができたら開始してください。</p>
            <button
              onClick={startMatch}
              className="bg-amber-600 hover:bg-amber-500 text-white font-bold py-3 px-10 rounded-lg transition"
            >
              対戦を始める
            </button>
          </div>
        </div>
      );
    } else {
      if (!p2Ready) {
        return <RulesScreen onNext={() => setP2Ready(true)} buttonLabel="準備完了" />;
      }
      return (
        <div className="min-h-screen bg-stone-900 flex items-center justify-center p-6 text-center">
          <p className="text-stone-400 animate-pulse">ホストが開始するのを待っています…</p>
        </div>
      );
    }
  }

  // マッチ終了
  if (game.matchOver) {
    const overallWinner =
      game.scores.p1 === game.scores.p2 ? "引き分け" : game.scores.p1 > game.scores.p2 ? game.p1Name : game.p2Name;
    return (
      <div className="min-h-screen bg-stone-900 flex items-center justify-center p-6">
        <BgmToggle />
        <div className="bg-stone-800 rounded-xl p-8 max-w-sm w-full text-center shadow-2xl border border-stone-700">
          <h2 className="text-2xl font-bold text-amber-400 mb-4">マッチ終了</h2>
          <div className="text-stone-300 mb-2">{game.p1Name}: {game.scores.p1}点</div>
          <div className="text-stone-300 mb-4">{game.p2Name}: {game.scores.p2}点</div>
          <div className="text-xl font-bold text-amber-300 mb-6">総合勝者: {overallWinner}</div>
          <button onClick={resetLocalSession} className="bg-amber-600 hover:bg-amber-500 text-white font-bold py-2 px-6 rounded-lg transition">
            ロビーへ戻る
          </button>
        </div>
      </div>
    );
  }

  const currentSide = sideOf(role, game.gameIndex);
  const isFirstMover = currentSide === "奴隷";
  const myCommitted = game.committed[role];
  const oppCommitted = game.committed[role === "p1" ? "p2" : "p1"];

  // 陣営の大表示（ゲームが変わるたびに一度表示）
  if (introSeenFor < game.gameIndex) {
    const isEmperor = currentSide === "皇帝";
    return (
      <div
        className={`min-h-screen flex flex-col items-center justify-center p-6 text-center ${
          isEmperor ? "bg-gradient-to-b from-amber-950 to-stone-900" : "bg-gradient-to-b from-red-950 to-stone-900"
        }`}
      >
        <div className="text-stone-400 text-sm mb-2">
          第{game.gameIndex}ゲーム目（{game.gameIndex <= 3 ? "1〜3戦目" : "4〜6戦目"}）
        </div>
        <div className="text-stone-300 text-base mb-3">{myName} の陣営は</div>
        <img src={IMG_OF[currentSide]} alt={currentSide} className="w-40 h-60 object-cover rounded-xl shadow-2xl border-2 border-amber-500/50 mb-4" />
        <div className={`text-5xl font-black mb-2 ${isEmperor ? "text-amber-400" : "text-red-400"}`}>{currentSide}側</div>
        <div className="text-stone-400 text-sm mb-8">
          {isFirstMover ? "先手（自分から選びます）" : "後手（相手が選んだ後に選びます）"}
        </div>
        <button
          onClick={() => setIntroSeenFor(game.gameIndex)}
          className={`font-bold py-3 px-10 rounded-lg text-white transition ${isEmperor ? "bg-amber-600 hover:bg-amber-500" : "bg-red-700 hover:bg-red-600"}`}
        >
          {game.gameIndex === 1 ? "対戦を始める" : "次のゲームへ"}
        </button>
      </div>
    );
  }

  const canSelect = !myCommitted && (isFirstMover || oppCommitted);
  const oppLabel = !oppCommitted ? "選択中…" : game.revealed ? "公開" : "選択済み";
  const myLabel = !myCommitted ? "" : game.revealed ? "公開" : "選択済み";

  const myPlayImg = game.plays[role] ? IMG_OF[identityOf(currentSide, game.plays[role])] : null;
  const oppSide = currentSide === "皇帝" ? "奴隷" : "皇帝";
  const oppPlayImg = game.plays[role === "p1" ? "p2" : "p1"]
    ? IMG_OF[identityOf(oppSide, game.plays[role === "p1" ? "p2" : "p1"])]
    : null;

  return (
    <div className="min-h-screen bg-stone-900 p-4 flex flex-col items-center gap-3">
      <BgmToggle />
      <div className="w-full max-w-md flex items-center justify-between text-stone-300 text-sm">
        <span>第 {game.gameIndex} / 6 ゲーム</span>
        <span className="font-bold text-amber-400">{myName}: {currentSide}側</span>
      </div>
      <div className="w-full max-w-md flex items-center justify-between text-xs text-stone-400 bg-stone-800/60 rounded-lg px-3 py-2">
        <span>{myName}: {game.scores[role]}点</span>
        <span>{oppName}: {game.scores[role === "p1" ? "p2" : "p1"]}点</span>
      </div>

      <div className="w-full max-w-md">
        <TriRelation />
      </div>

      <div className="flex items-start justify-center gap-8 mt-2">
        <FlipCard frontImg={oppPlayImg} flipped={game.revealed} label={oppName} sublabel={oppLabel} />
        <FlipCard frontImg={myPlayImg} flipped={game.revealed} label={myName} sublabel={myLabel} />
      </div>

      <div className="h-8 text-center text-stone-200 text-sm font-medium">{game.lastResult}</div>

      {canSelect && (
        <div className="w-full max-w-md flex flex-col items-center gap-3 mt-2">
          <div className="text-stone-400 text-xs">
            {!isFirstMover ? `${oppName}（先手）が選び終えました。カードを選んでください。` : "先手です。カードを選んでください。"}
          </div>
          <div className="flex gap-2 flex-wrap justify-center">
            {game.hands[role].map((card) => (
              <button key={card.id} onClick={() => handleSelect(card.id)} className="focus:outline-none">
                <div
                  className={`w-16 h-24 rounded-lg overflow-hidden border-2 transition ${
                    selectedId === card.id ? "border-amber-400 scale-105 -translate-y-1" : "border-stone-600"
                  }`}
                >
                  <img src={card.type === "citizen" ? CITIZEN_IMG : IMG_OF[currentSide]} alt={card.type} className="w-full h-full object-cover" />
                </div>
              </button>
            ))}
          </div>
          <button
            onClick={handleConfirm}
            disabled={!selectedId}
            className={`mt-2 font-bold py-2 px-8 rounded-lg transition ${
              selectedId ? "bg-amber-600 hover:bg-amber-500 text-white" : "bg-stone-700 text-stone-500 cursor-not-allowed"
            }`}
          >
            決定
          </button>
        </div>
      )}

      {!canSelect && !myCommitted && (
        <div className="text-stone-400 text-sm animate-pulse mt-2">{oppName}（先手）の入力を待っています…</div>
      )}
      {myCommitted && !oppCommitted && (
        <div className="text-stone-400 text-sm animate-pulse mt-2">{oppName}の入力を待っています…</div>
      )}
    </div>
  );
}

function RulesScreen({ onNext, buttonLabel = "対戦を始める" }) {
  return (
    <div className="min-h-screen bg-stone-900 flex items-center justify-center p-6">
      <div className="bg-stone-800 rounded-xl p-6 max-w-md w-full shadow-2xl border border-stone-700">
        <h2 className="text-xl font-bold text-amber-400 mb-4 text-center">ルール説明</h2>
        <div className="mb-4">
          <TriRelation />
        </div>
        <ul className="text-stone-300 text-sm space-y-2 list-disc pl-5 mb-6">
          <li>カードは「皇帝」「市民」「奴隷」の三すくみ。皇帝は市民に勝ち、市民は奴隷に勝ち、奴隷は皇帝に勝ちます。</li>
          <li>皇帝側は皇帝1枚+市民4枚、奴隷側は奴隷1枚+市民4枚を持ちます。</li>
          <li>毎ラウンド、両者は手札から1枚を伏せて同時に出し合います。</li>
          <li>市民同士が出た場合はドローとなり、残りのカードから再戦します。</li>
          <li>1マッチは6ゲーム制。前半3戦・後半3戦で皇帝側と奴隷側を入れ替えます。</li>
          <li>皇帝側の勝利は1点、奴隷側の勝利は5点として、その回の陣営を持っていた人に加算されます。</li>
          <li>6ゲーム終了時の合計点が多い方が勝者です。</li>
        </ul>
        <button onClick={onNext} className="w-full bg-amber-600 hover:bg-amber-500 text-white font-bold py-2 rounded-lg transition">
          {buttonLabel}
        </button>
      </div>
    </div>
  );
}
