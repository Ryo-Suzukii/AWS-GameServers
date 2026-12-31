"use strict"

// 自動ドア（手動）: ドアと 1 日の進行。描画には依存しないので、画面なしでも何日ぶんも回せる（window.__simulate）。

// ---------------------------------------------------------------------------
// Sim: ドアと 1 日の進行。1/120 秒きざみで進め、描画には依存しない（__simulate でも使う）
// ---------------------------------------------------------------------------
const Sim = (() => {
  const DAY = 45
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
  const smooth = (p) => p * p * (3 - 2 * p)
  // 初めての 1 日の並び。時刻は「ガラスに着く時刻」（通行人はセンサーの範囲のまんなかを通る時刻）
  const FIRST = [
    [2.6, "walker"], [5.2, "passer"], [7.6, "phone"], [10.4, "granny"],
    [13.0, "pigeon"], [15.0, "mirror"], [18.2, "turner"], [20.6, "reader"], [22.0, "passer"], [25.5, "courier"], [28.0, "kid"],
    [30.6, "runner"], [32.4, "walker"], [33.0, "walker"], [34.6, "passer"], [36.2, "phone"], [37.6, "reader"], [39.6, "walker"], [41.2, "runner"], [43.4, "walker"],
  ]
  const DUR = { walker: 2.4, phone: 1.5, runner: 1.0, courier: 3.0, granny: 4.0, kid: 1.6, pigeon: 3.0, mirror: 1.8 }
  const LEAD = { turner: 2.3, passer: 0.95, reader: 4.35 }
  const REAL = { walker: 1, phone: 1, runner: 1, courier: 1, turner: 1, granny: 1, kid: 1 }
  const PROTECT = { granny: 1, kid: 1, pigeon: 1, manager: 1, queue: 1 }
  const SLOTS = [[-0.62, 0.93], [0.58, 0.94], [-0.95, 0.87], [0.92, 0.86]]
  const PASS_SPEED = 1.73
  const PASS_RANGE = 0.7
  const VERDICTS = ["kabe", "kaiten", "ana", "hanbiraki", "hato", "reitouko", "honmono", "hobo-jidou", "shudou", "tatetsuke", "yaya-kabe", "hobo-kabe", "kabe-kaihei", "yaya-ana", "hobo-ana", "reizouko"]

  function schedule(seed, first) {
    const rnd = HG.rng(seed)
    const list = FIRST.map(([at, kind]) => ({ at, kind }))
    if (!first) {
      // 2 日目からは、朝・昼・夜のそれぞれの中で順番を入れ替える（2 人連れと最後の客は動かさない）
      for (const idx of [[0, 1, 2, 3], [4, 5, 6, 7, 8, 9, 10], [11, 14, 15, 16, 17, 18]]) {
        const kinds = rnd.shuffle(idx.map((i) => list[i].kind))
        idx.forEach((i, n) => (list[i].kind = kinds[n]))
      }
      for (let i = 0; i < list.length; i++) if (i !== 13) list[i].at += rnd.range(-0.1, 0.1)
      list[13].at = list[12].at + 0.6
    }
    let side = rnd.chance(0.5) ? 1 : -1
    let customers = 0
    for (const e of list) {
      e.a = rnd.int(6)
      e.b = rnd.int(5)
      e.x0 = rnd.range(-1, 1)
      e.xc = rnd.range(-0.42, 0.42)
      e.enters = rnd.chance(0.5)
      side = -side
      e.dir = side
      // 初めての日は、最初の 2 人だけ少しゆっくり歩く
      const slow = first && REAL[e.kind] && e.kind !== "granny" && customers < 2 ? 1.15 : 1
      if (REAL[e.kind]) customers++
      e.dur = (DUR[e.kind] || 0) * slow
      e.appear = e.at - (LEAD[e.kind] || e.dur)
      e.lead = e.kind === "pigeon"
    }
    list[12].xc = -0.22
    list[13].xc = 0.24
    return list.sort((p, q) => p.appear - q.appear)
  }

  function create(o) {
    const from = o.from
    const d = {
      seed: o.seed >>> 0, first: !!o.first, bot: o.bot || "", mute: !!o.mute,
      phase: o.attract ? "attract" : "day", t: 0, now: 0, closing: 0,
      W: 0, held: false, hang: 0, soft: false, tapBoost: false, doorMode: "", doorT: 0, pressAt: -9, firstOpen: false,
      temp: 20, bonks: 0, pinches: 0, entered: 0, gaveUp: 0, awkward: 0, guilt: 0, pigeons: 0, presses: 0,
      holdTime: 0, openTime: 0, halfTime: 0, waited: 0,
      flags: {}, prints: [], extras: [], visitors: [], queue: o.attract ? [] : schedule(o.seed, !!o.first), qi: 0, nextId: 1,
      events: [], lastReal: -9, welcome: 0, pigeonStage: 0, slots: [0, 0, 0, 0], botRnd: HG.rng((o.seed ^ 0x5bd1e995) >>> 0),
      begun: false, mgrGo: -1, queued: false, kounin: false, grpIn: -1, shield: false, carry: false,
    }
    if (from) {
      // 題名の場面から続けて始める: ドアと、外にいる店長たちを引き継ぐ
      d.W = from.W
      d.held = from.held
      d.hang = from.hang
      d.soft = from.soft
      d.tapBoost = from.tapBoost
      d.pressAt = from.pressAt
      d.now = from.now
      d.visitors = from.visitors
      d.extras = from.extras
      d.mgrGo = from.mgrGo
      d.begun = true
      d.nextId = from.nextId
      // 店長を入れるための長押しは、開店前の出来事。指を離すまでは、その日の「押した回数」「押した時間」に入れない
      d.carry = d.held
      d.shield = d.held
      // 「ウィーン」は題名の場面でもう出ているので、その日のうちにもう一度は出さない
      d.firstOpen = from.firstOpen
    }
    if (o.attract) {
      const v = spawn(d, { kind: "manager", a: 0, b: 0, x0: -0.1, xc: -0.36, dir: 1, dur: 1.6, appear: 0, at: 1.6 })
      v.z0 = 0.33
    }
    return d
  }

  function emit(d, type, v, key, n) {
    if (!d.mute) d.events.push({ type, v, key, n })
  }
  const say = (d, key, n) => emit(d, "say", null, key, n)

  function set(v, state) {
    v.state = state
    v.st = 0
  }

  function spawn(d, e) {
    const k = e.kind
    const v = {
      id: d.nextId++, kind: k, e, state: "approach", st: 0, age: 0, p: 0, dur: e.dur || 1,
      x: e.x0, z: 0, x0: e.x0, z0: 0, x1: e.xc, z1: 1, dir: e.dir, look: Art.look(k, e.a, e.b), size: 1, ease: 0,
      real: !!REAL[k], protect: !!PROTECT[k], bonked: false, pinched: false, counted: false, saw: false, trig: false, closed: false,
      n: 0, slot: -1, spread: false, sad: false, pecks: 0, lead: !!e.lead, after: "", guilt: false, dodged: false,
      botLate: 0, botFake: false, dead: false, group: e.group || 0, hitW: 0,
    }
    v.size = v.look.size
    v.botLate = d.botRnd.chance(0.3) ? (k === "runner" || k === "phone" || k === "turner" ? 0.45 : 0.25) : 0
    v.botFake = d.botRnd.chance(0.5)
    if (k === "turner") {
      set(v, "cross")
      v.z = 0.6
      v.x = -e.dir * 2.25
    } else if (k === "passer") {
      set(v, "cross")
      v.z = 0.86
      v.x = -e.dir * 1.65
    } else if (k === "reader") {
      set(v, "toBoard")
      v.z = 0.88
      v.x = 1.8
      v.dir = -1
    } else if (k === "mirror") {
      v.z0 = 0.1
      v.z1 = 0.93
      // ガラスの前で待っている人（おばあちゃん、子ども）とは反対側に立つ
      const taken = d.visitors.filter((o) => o.kind === "granny" || o.kind === "kid").map((o) => (o.state === "approach" ? o.x1 : o.x))
      const spots = [0.16 * e.dir, -0.16 * e.dir, 0.5 * e.dir, -0.5 * e.dir]
      v.x1 = spots.find((x) => taken.every((t) => Math.abs(t - x) >= 0.28)) ?? spots[0]
      v.ease = 1
    } else if (k === "granny") {
      v.z1 = 0.9
      v.x0 = e.x0 * 0.5
      v.x1 = -0.14
    } else if (k === "kid") {
      v.z1 = 0.985
      v.x1 = 0.1
    } else if (k === "pigeon") {
      v.z0 = 0.3
      v.z1 = 0.97
      v.x0 = e.x0 * 0.7
      v.x1 = e.xc * 2 + (e.lead ? -0.2 : 0.25)
    } else if (k === "queue") {
      v.z0 = 0.1
      v.z1 = e.z1
      v.x1 = e.xc
    }
    // 現れる時刻をすでに過ぎていたら、そのぶん進めておく
    const skip = d.phase === "day" ? d.t - e.appear : 0
    if (skip > 0.02 && v.state === "approach") v.p = Math.min(0.9, skip / v.dur)
    if (v.state === "approach") v.z = v.z0 + (v.z1 - v.z0) * v.p
    d.visitors.push(v)
    return v
  }

  function addPigeons(d, at, grp) {
    for (let i = 0; i < 2; i++) {
      const e = { grp, kind: "pigeon", at: at + i * 0.5, dur: 3, a: i, b: i, x0: i ? 0.8 : -0.6, xc: i ? 0.12 : -0.05, dir: i ? -1 : 1, enters: false, lead: i === 0 }
      e.appear = e.at - 3
      let j = d.qi
      while (j < d.queue.length && d.queue[j].appear <= e.appear) j++
      d.queue.splice(j, 0, e)
    }
  }

  function takeSlot(d, v) {
    const order = v.x <= 0 ? [0, 1, 2, 3] : [1, 0, 3, 2]
    // メニューの前に人がいる間は、そのすぐ横（右の手前）は使わない
    const atBoard = d.visitors.some((o) => o.kind === "reader" && (o.state === "toBoard" || o.state === "read" || o.state === "nod" || o.state === "tilt"))
    let pick = atBoard ? order.find((i) => i !== 1) : order[0]
    for (const i of order) {
      if (atBoard && i === 1) continue
      if (!d.slots[i]) {
        pick = i
        break
      }
    }
    d.slots[pick] = v.id
    v.slot = pick
    v.x1 = SLOTS[pick][0]
    v.z1 = SLOTS[pick][1]
  }

  function freeSlot(d, v) {
    if (v.slot >= 0 && d.slots[v.slot] === v.id) d.slots[v.slot] = 0
    v.slot = -1
  }

  function leave(d, v) {
    freeSlot(d, v)
    set(v, "leave")
    v.dir = Math.abs(v.x) < 0.08 ? v.e.dir || 1 : v.x > 0 ? 1 : -1
  }

  function enter(d, v, state) {
    set(v, state)
    v.xt = clamp(v.x, -0.07, 0.07)
    if (v.kind === "manager") {
      if (!d.begun) {
        d.begun = true
        d.mgrGo = d.now
        say(d, "cap.morning")
        emit(d, "begin", v)
      }
    } else if (!v.counted) {
      v.counted = true
      // 題名の場面で店長のうしろに並んだ人は、開店前からいた人なので、来店には数えない
      if (d.phase !== "attract" && v.kind !== "queue") {
        d.entered++
        if (state === "squeeze" && !v.bonked) say(d, "cap.shoulder")
        else if (state === "jam") {
          d.flags.boxes = 1
          say(d, "cap.boxes")
        } else if (v.kind === "granny" && v.st0 > 2) say(d, "cap.grannyIn")
        else if (!v.bonked && !v.guilt && d.welcome++ % 3 === 0) say(d, "cap.welcome")
      }
    }
    emit(d, "enter", v, state)
  }

  function tryEnter(d, v) {
    const courier = v.kind === "courier"
    if (d.W >= 0.5) {
      enter(d, v, courier && d.W < 0.9 ? "jam" : "through")
      return true
    }
    if (d.W >= 0.15 || d.held) {
      enter(d, v, courier ? "jam" : "squeeze")
      return true
    }
    return false
  }

  function bonk(d, v) {
    set(v, "bonk")
    v.bonked = true
    v.hitW = d.W
    if (v.kind === "manager") say(d, "cap.mgrBonk")
    else if (d.phase === "day") {
      d.bonks++
      v.n = d.bonks
      if (v.kind === "phone") d.flags["phone-bonk"] = 1
      if (v.kind === "runner" && d.W < 0.02) {
        v.spread = true
        d.flags["runner-print"] = 1
      }
    }
    emit(d, "bonk", v)
  }

  function addPrint(d, v) {
    const print = { k: v.spread ? "spread" : v.kind, x: v.x, s: v.size, n: v.n, born: d.now, a: v.e.a, b: v.e.b }
    if (v.n > 0) d.prints.push(print)
    else d.extras.push(print)
    emit(d, "print", v)
  }

  function startLate(d, v) {
    freeSlot(d, v)
    set(v, "late")
    v.x0 = v.x
    v.z0 = v.z
    v.x1 = clamp(v.x * 0.15, -0.12, 0.12)
    v.z1 = 1
  }

  function pigeonIn(d, v) {
    d.pigeons++
    d.flags.pigeon = 1
    say(d, d.pigeons === 1 ? "cap.pigeon1" : "cap.pigeonN", d.pigeons)
    set(v, "through")
    v.xt = clamp(v.x, -0.2, 0.2)
    emit(d, "enter", v, "through")
    if (v.lead) {
      d.grpIn = v.e.grp || 0
      if (d.pigeonStage < 2 && d.t + 8.5 < 43) {
        d.pigeonStage++
        addPigeons(d, d.t + 8, d.pigeonStage)
      }
    }
  }

  // 入る気のない人の前で、開けてしまったか
  const fakeOpen = (d) => d.phase === "day" && d.W >= 0.5 && d.t - d.lastReal >= 1.0

  // ハトは人のいないときにだけ入る（客のために開けたドアには、まぎれこまない）
  // 2 羽目は、先に入った 1 羽目についていく
  const pigeonOpen = (d, v) => (v.lead ? d.W >= 0.4 && d.t - d.lastReal >= 1.0 : d.W >= 0.25 && d.grpIn === (v.e.grp || 0))

  function retarget(v, x1) {
    const k = smooth(v.p)
    v.x0 = (v.x - x1 * k) / (1 - k)
    v.x1 = x1
  }

  function dodge(d, v) {
    v.dodged = true
    // すでに跡のある場所は、なんとなく避ける（跡が重なりすぎないように）
    if (d.W < 0.4 && d.prints.length + d.extras.length > 0) {
      let best = v.x1
      let bestScore = -1
      for (let i = 0; i < 9; i++) {
        const x = -0.42 + i * 0.105
        let score = 9
        for (const q of d.prints) score = Math.min(score, Math.abs(q.x - x))
        for (const q of d.extras) score = Math.min(score, Math.abs(q.x - x))
        score -= Math.abs(x - v.x1) * 0.15
        if (score > bestScore) {
          bestScore = score
          best = x
        }
      }
      retarget(v, best)
    }
    for (const o of d.visitors) {
      if (o === v || o.z < 0.85) continue
      const s = o.state
      if (s !== "wait" && s !== "press" && s !== "mirror" && s !== "dance" && s !== "aside") continue
      if (Math.abs(o.x - v.x1) < 0.5) {
        retarget(v, clamp(o.x >= v.x1 ? o.x - 0.56 : o.x + 0.56, -0.42, 0.42))
        return
      }
    }
  }

  function arrive(d, v) {
    const k = v.kind
    if (k === "granny") {
      v.st0 = 0
      if (d.W >= 0.5) enter(d, v, "through")
      else set(v, "wait")
    } else if (k === "kid") {
      if (d.W >= 0.4) enter(d, v, "through")
      else {
        d.flags["kid-nose"] = 1
        set(v, "press")
        emit(d, "kidpress", v)
      }
    } else if (k === "pigeon") {
      if (pigeonOpen(d, v)) pigeonIn(d, v)
      else set(v, "wait")
    } else if (k === "mirror") set(v, "mirror")
    else if (k === "queue") set(v, "dance")
    else if (!tryEnter(d, v)) set(v, "pending")
  }

  function stepVisitor(d, v, dt) {
    v.st += dt
    v.age += dt
    const k = v.kind
    if (d.phase === "closing" && !v.closed) {
      // 閉店。まだ外にいる人は帰る
      v.closed = true
      const s = v.state
      if (s !== "through" && s !== "squeeze" && s !== "jam" && s !== "inside" && s !== "leave" && s !== "bonk" && s !== "slide") leave(d, v)
    }
    switch (v.state) {
      case "approach": {
        v.p = Math.min(1, v.p + dt / v.dur)
        const p = v.p
        v.z = v.z0 + (v.z1 - v.z0) * (v.ease ? 1 - (1 - p) * (1 - p) : p)
        v.x = v.x0 + (v.x1 - v.x0) * smooth(p)
        if (v.real && (1 - p) * v.dur < 1) d.lastReal = d.t
        if (!v.dodged && p > 0.45 && p < 0.7 && v.z1 === 1) dodge(d, v)
        // ドアが開いていれば、すきまのまんなかへ寄る
        if (v.z1 === 1 && d.W >= 0.4 && Math.abs(v.x1) > 0.06) v.x1 -= Math.sign(v.x1) * Math.min(Math.abs(v.x1) - 0.06, 2.4 * dt)
        if (p >= 1) arrive(d, v)
        break
      }
      case "pending":
        d.lastReal = d.t
        if (d.held || d.W >= 0.15) tryEnter(d, v)
        else if (v.st >= 0.08) bonk(d, v)
        break
      case "bonk":
        d.lastReal = d.t
        if (d.W >= 0.5) v.saw = true
        if (v.st >= 0.55 || (v.st > 0.22 && d.W > 0.25)) {
          set(v, "slide")
          addPrint(d, v)
        }
        break
      case "slide":
        d.lastReal = d.t
        if (d.W >= 0.5) v.saw = true
        if (d.W > 0.25 && v.st < 0.42) v.st = 0.42
        if (v.st >= 0.6) {
          if (v.spread) say(d, "cap.spread")
          if (d.phase === "closing") leave(d, v)
          else if (v.saw && k !== "manager") {
            say(d, "cap.doumo")
            startLate(d, v)
          } else {
            if (k === "manager") {
              v.x1 = 0
              v.z1 = 0.9
            } else takeSlot(d, v)
            set(v, "aside")
            v.x0 = v.x
            v.z0 = v.z
          }
        }
        break
      case "aside": {
        d.lastReal = d.t
        if (d.W >= 0.5) v.saw = true
        const p = Math.min(1, v.st / 0.45)
        v.x = v.x0 + (v.x1 - v.x0) * smooth(p)
        v.z = v.z0 + (v.z1 - v.z0) * smooth(p)
        if (p >= 1) set(v, "dance")
        break
      }
      case "dance":
        if (k === "manager") {
          if (d.held && d.now - d.pressAt >= 0.3 && d.W >= 0.5 && !d.begun) {
            d.begun = true
            d.mgrGo = d.now
            say(d, "cap.morning")
            startLate(d, v)
            emit(d, "begin", v)
          }
        } else if (k === "queue") {
          // 並んでいた人は、店長に続いてすぐ入る（長く開いたままにすると、その日の最初の客が、押していないのに入ってしまう）
          if (d.mgrGo >= 0 && d.now - d.mgrGo > 0.25 + 0.2 * v.group) startLate(d, v)
        } else {
          d.lastReal = d.t
          if (d.W >= 0.5) v.saw = true
          if (v.saw && v.st > 0.12) {
            say(d, "cap.doumo")
            startLate(d, v)
          } else if (v.st >= 2.4) {
            d.gaveUp++
            d.flags["gave-up"] = 1
            say(d, "cap.giveup")
            v.sad = true
            leave(d, v)
          }
        }
        break
      case "late": {
        d.lastReal = d.t
        const p = Math.min(1, v.st / 0.35)
        v.x = v.x0 + (v.x1 - v.x0) * smooth(p)
        v.z = v.z0 + (v.z1 - v.z0) * p
        if (p >= 1) {
          v.pinched = true
          enter(d, v, d.W >= 0.5 ? "through" : "squeeze")
        }
        break
      }
      case "through":
        d.lastReal = d.t
        v.z += (1 - v.z) * Math.min(1, dt * 8)
        v.x += (v.xt - v.x) * Math.min(1, dt * 9)
        if (v.st >= (k === "granny" ? 1.1 : k === "pigeon" ? 0.5 : 0.45)) {
          if (k === "pigeon") {
            emit(d, "pigeon-in", v)
            v.dead = true
          } else if (k === "manager") {
            emit(d, "mgr-in", v)
            v.dead = true
          } else set(v, "inside")
        }
        break
      case "squeeze":
        d.lastReal = d.t
        v.z += (1 - v.z) * Math.min(1, dt * 8)
        v.x += (v.xt - v.x) * Math.min(1, dt * 9)
        if (v.st >= 0.9) {
          if (k === "manager") {
            emit(d, "mgr-in", v)
            v.dead = true
          } else set(v, "inside")
        }
        break
      case "jam":
        d.lastReal = d.t
        if (v.st >= 0.8) set(v, "through")
        break
      case "inside":
        if (v.st >= 1.4) v.dead = true
        break
      case "leave":
        v.x += v.dir * (v.sad ? 1.0 : k === "kid" ? 2.2 : 1.5) * dt
        v.z += (0.84 - v.z) * Math.min(1, dt * 1.5)
        if (Math.abs(v.x) > 2.3) v.dead = true
        break
      case "cross":
        if (k === "turner") {
          v.x += v.dir * 1.5 * dt
          if (v.st >= 1.3) set(v, "look")
          break
        }
        v.x += v.dir * PASS_SPEED * dt
        if (!v.trig && Math.abs(v.x) < PASS_RANGE && fakeOpen(d)) {
          v.trig = true
          d.awkward++
          say(d, "cap.awkward")
          emit(d, "wind", v)
          v.after = "cross"
          set(v, "bow")
        }
        if (Math.abs(v.x) > 1.7 && v.x * v.dir > 0) v.dead = true
        break
      case "look":
        if (v.st >= 0.3) {
          set(v, "approach")
          v.p = 0
          v.dur = 0.7
          v.x0 = v.x
          v.z0 = v.z
          v.x1 = v.e.xc
          v.z1 = 1
        }
        break
      case "bow":
        if (v.st >= 1.0) {
          if (v.after === "leave") leave(d, v)
          else set(v, v.after)
        }
        break
      case "mirror":
        if (!v.trig && fakeOpen(d)) {
          v.trig = true
          d.awkward++
          d.flags["mirror-eye"] = 1
          say(d, "cap.eye")
          emit(d, "wind", v)
          v.after = "leave"
          set(v, "bow")
        } else if (v.st >= 2.2) {
          d.flags["mirror-used"] = 1
          say(d, "cap.mirror")
          leave(d, v)
        }
        break
      case "toBoard":
        v.x = 1.8 + (0.62 - 1.8) * Math.min(1, v.st / 1.2)
        if (v.st >= 1.2) {
          v.dir = 1
          set(v, "read")
        }
        break
      case "read":
        if (!v.trig && fakeOpen(d)) {
          v.trig = true
          v.guilt = true
          d.guilt++
          d.flags.guilt = 1
          say(d, "cap.guilt")
          emit(d, "wind", v)
          set(v, "nod")
        } else if (v.st >= 2.2) set(v, v.e.enters ? "nod" : "tilt")
        break
      case "nod":
        if (v.st >= 0.35) {
          v.real = true
          set(v, "approach")
          v.p = 0
          v.dur = 0.6
          v.x0 = v.x
          v.z0 = v.z
          v.x1 = v.e.xc
          v.z1 = 1
        }
        break
      case "tilt":
        if (v.st >= 0.5) {
          leave(d, v)
          v.dir = 1
        }
        break
      case "wait":
        if (k === "granny") {
          d.lastReal = d.t
          d.waited += dt
          v.st0 = v.st
          if (d.W >= 0.5) enter(d, v, "through")
          else if (v.st >= 6) {
            d.gaveUp++
            d.flags["granny-left"] = 1
            say(d, "cap.grannyLeft")
            v.sad = true
            leave(d, v)
          }
        } else {
          if (v.pecks < 2 && v.st >= 0.9 + v.pecks * 0.8) {
            v.pecks++
            emit(d, "peck", v)
          }
          if (pigeonOpen(d, v)) pigeonIn(d, v)
          else if (v.st >= 3) {
            if (v.lead) say(d, "cap.pigeonLeft")
            leave(d, v)
          }
        }
        break
      case "press":
        d.lastReal = d.t
        if (d.W >= 0.4 || v.st >= 3) {
          d.extras.push({ k: "kid", x: v.x, s: v.size, n: 0, born: d.now, a: v.e.a, b: v.e.b })
          if (d.W >= 0.4) enter(d, v, "through")
          else {
            say(d, "cap.kidLeft")
            leave(d, v)
          }
        }
        break
    }
  }

  function stepDoor(d, dt) {
    if (d.doorMode === "pinch") {
      d.doorT -= dt
      if (d.doorT <= 0) d.doorMode = "bounce"
      return
    }
    if (d.doorMode === "bounce") {
      d.W = Math.min(0.6, d.W + 3.5 * dt)
      if (d.W >= 0.6) {
        d.doorMode = ""
        d.hang = 0.12
      }
      return
    }
    if (d.held || (d.tapBoost && d.W < 0.35)) {
      // 0 → 0.5 は 0.12 秒（人ひとりぶんまで一気に）、0.5 → 1 は 0.38 秒
      d.W = Math.min(1, d.W + (d.W < 0.5 ? 0.5 / 0.12 : 0.5 / 0.38) * dt)
      if (!d.held && d.W >= 0.35) {
        d.tapBoost = false
        d.hang = 0.12
      }
      return
    }
    d.tapBoost = false
    let protect = false
    let immune = false
    let victim = null
    for (const v of d.visitors) {
      const s = v.state
      if (s !== "through" && s !== "squeeze" && s !== "jam") continue
      if (v.protect) protect = true
      else if (v.pinched || d.soft || d.shield || d.phase !== "day") immune = true
      else victim = v
    }
    if ((protect || immune) && d.W < 0.3) {
      // はさめない相手のときは、ドアのほうがよける
      d.W = Math.min(0.3, d.W + 3 * dt)
      return
    }
    if (protect) {
      // 押していないのにドアが開いたままになる。この間に入ってきた人は、閉まりきるまで、はさんだことにしない
      d.shield = true
      return
    }
    if (d.hang > 0) {
      d.hang -= dt
      return
    }
    if (d.W <= 0) return
    let nw = Math.max(0, d.W - 1.25 * dt)
    if (victim && nw < 0.3) {
      victim.pinched = true
      d.pinches++
      d.flags.pinch = 1
      d.doorMode = "pinch"
      d.doorT = 0.4
      d.W = Math.min(d.W, 0.3)
      say(d, "cap.pinch")
      emit(d, "pinch", victim)
      return
    }
    if (immune && nw < 0.32) nw = Math.min(d.W, 0.32)
    if (nw === 0) {
      emit(d, "shut")
      d.shield = false
    }
    d.W = nw
  }

  function setHeld(d, on, soft) {
    on = !!on
    if (on === d.held) return
    if (d.phase === "closing" && on) return
    d.held = on
    if (!on) d.carry = false
    if (on) {
      d.pressAt = d.now
      d.soft = false
      d.shield = false
      d.tapBoost = false
      d.hang = 0
      if (d.phase === "day") d.presses++
      if (!d.firstOpen) {
        d.firstOpen = true
        emit(d, "ween")
      }
      emit(d, "press")
    } else {
      // 指が勝手に離れたとき（着信など）は、少し長く待ってから閉まる。はさんだ数にも入れない
      d.soft = !!soft
      d.hang = soft ? 0.3 : 0.12
      if (d.now - d.pressAt < 0.08 && d.W < 0.35) d.tapBoost = true
      emit(d, "release")
    }
  }

  // ---- 自動で遊ぶ（調整とテスト用。?bot= と __simulate） ----
  function botWants(d) {
    const bot = d.bot
    if (bot === "always") return true
    if (bot === "never") return false
    if (bot === "tap") return d.t % (1 / 1.5) < 0.12
    const novice = bot === "novice"
    for (const v of d.visitors) {
      const s = v.state
      if (v.kind === "pigeon" || v.kind === "manager" || v.kind === "queue") continue
      const lead = (v.kind === "courier" ? 0.55 : 0.3) - (novice ? v.botLate : 0)
      if (v.real) {
        if (s === "approach") {
          if ((1 - v.p) * v.dur <= lead) return true
        } else if (s !== "cross" && s !== "look" && s !== "inside" && s !== "leave" && s !== "toBoard" && s !== "read" && s !== "nod" && s !== "tilt" && s !== "bow") {
          if (s === "pending" && novice && v.botLate && v.st < v.botLate - 0.3) continue
          return true
        }
      } else if (novice && v.botFake) {
        if ((s === "cross" && Math.abs(v.x) < 0.5) || (s === "mirror" && v.st > 0.4) || (s === "read" && v.st > 0.8)) return true
      }
    }
    return false
  }

  function step(d, dt) {
    d.now += dt
    if (d.phase === "day") {
      if (d.bot) setHeld(d, botWants(d))
      d.t += dt
      // 開店前からの長押しは、開店して 1.5 秒たったら、その日の「押している」に数え始める
      // （押しっぱなしのまま 1 日を過ごした人が「一度も開けなかった」ことにならないように）
      if (d.carry && d.t > 1.5) d.carry = false
      if (d.held && !d.carry) d.holdTime += dt
      if (d.W >= 0.5) d.openTime += dt
      if (d.W >= 0.15 && d.W < 0.7) d.halfTime += dt
      // 室温: 開いているぶんだけ下がり、閉めきっていると少しずつ戻る
      if (d.W > 0) d.temp = Math.max(-2, d.temp - 0.6 * d.W * dt)
      else d.temp = Math.min(20, d.temp + 0.25 * dt)
      while (d.qi < d.queue.length && d.queue[d.qi].appear <= d.t) spawn(d, d.queue[d.qi++])
      // 10 人ぶつかった日は、閉店の少し前に後任（本物の自動ドア）が届く。字幕を読む時間があるうちに出す
      if (!d.kounin && d.t >= 42.2 && d.bonks >= 10) {
        d.kounin = true
        d.flags.kounin = 1
        say(d, "cap.kounin")
        emit(d, "kounin")
      }
      if (d.t >= DAY) {
        d.t = DAY
        setHeld(d, false, true)
        d.phase = "closing"
        emit(d, "close")
      }
    } else if (d.phase === "closing") d.closing += dt
    else if (!d.queued && d.now >= 8 && d.pressAt < 0 && !d.begun) {
      // 題名の場面でだれもさわらないと、店長のうしろに人が並ぶ
      d.queued = true
      const spots = [[-0.55, 0.84], [0.5, 0.82], [-0.02, 0.74]]
      spots.forEach(([x, z], i) => {
        const v = spawn(d, { kind: "queue", a: i + 1, b: i + 2, x0: i === 1 ? 1.2 : -1.2 + i * 0.4, xc: x, z1: z, dir: 1, dur: 1.7 + i * 0.35, appear: 0, at: 0, group: i })
        v.protect = true
      })
    }
    stepDoor(d, dt)
    const list = d.visitors
    for (let i = 0; i < list.length; i++) stepVisitor(d, list[i], dt)
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].dead) {
        freeSlot(d, list[i])
        list.splice(i, 1)
      }
    }
  }

  // 次にガラスに着く人と、それまでの秒数（テスト用）
  function next(d) {
    let id = ""
    let eta = Infinity
    const consider = (kind, t) => {
      if (t >= 0 && t < eta) {
        eta = t
        id = kind
      }
    }
    for (const v of d.visitors) {
      const s = v.state
      if (s === "approach" && v.kind !== "mirror" && v.kind !== "queue") consider(v.kind, (1 - v.p) * v.dur)
      else if (v.kind === "turner" && s === "cross") consider(v.kind, 2.3 - v.st)
      else if (s === "look") consider(v.kind, 1.0 - v.st)
      else if ((s === "toBoard" || s === "read") && v.e.enters) consider(v.kind, v.e.at - d.t)
      else if (s === "nod") consider(v.kind, 0.95 - v.st)
    }
    for (let i = d.qi; i < d.queue.length; i++) {
      const e = d.queue[i]
      if (e.kind === "passer" || e.kind === "mirror" || (e.kind === "reader" && !e.enters)) continue
      consider(e.kind, e.at - d.t)
    }
    return eta === Infinity ? { id: "", eta: -1 } : { id, eta: Math.round(eta * 1000) / 1000 }
  }

  function verdict(r) {
    // 「壁」は、ほとんど押さず、ドアもほとんど開いていなかった日（開店前からの長押しで開いていた日は、壁にしない）
    if (r.holdTime < 0.3 && r.openRatio < 0.9) return "kabe"
    // 連打は、ドアがほとんど開きっぱなしになるので、「穴」より先に見る
    if (r.presses >= 70) return "kaiten"
    if (r.openRatio >= 0.9) return "ana"
    if (r.halfRatio >= 0.6) return "hanbiraki"
    if (r.pigeons >= 5) return "hato"
    if (r.temp <= 0) return "reitouko"
    if (r.bonks === 0 && r.pinches === 0 && r.gaveUp === 0 && r.temp >= 13) return "honmono"
    if (r.bonks <= 1 && r.pinches <= 1 && r.temp >= 10) return "hobo-jidou"
    if (r.bonks <= 2 && r.temp >= 10) return "shudou"
    if (r.bonks >= 4 && r.temp < 7.5) return "tatetsuke"
    if (3 * r.bonks >= 20 - r.temp) return r.bonks <= 3 ? "yaya-kabe" : r.bonks <= 6 ? "hobo-kabe" : "kabe-kaihei"
    return r.temp >= 7.5 ? "yaya-ana" : r.temp >= 3.5 ? "hobo-ana" : "reizouko"
  }

  const MANAGER_VOICE = { kabe: 1, ana: 1, kaiten: 1, hanbiraki: 1, hato: 1, reitouko: 1 }
  function voice(r) {
    if (MANAGER_VOICE[r.verdict]) return "mgr"
    const f = r.flags
    if (f.includes("gave-up")) return "gaveup"
    if (f.includes("phone-bonk")) return "phone"
    if (f.includes("runner-print")) return "runner"
    if (f.includes("pinch")) return "pinch"
    if (r.waited >= 4) return "granny"
    if (f.includes("mirror-used")) return "mirror-used"
    if (f.includes("mirror-eye")) return "mirror-eye"
    if (f.includes("guilt")) return "guilt"
    if (f.includes("pigeon")) return "pigeon"
    if (f.includes("boxes")) return "boxes"
    if (r.temp < 8) return "cold"
    return "plain"
  }

  function result(d) {
    const p = HG.day.parts()
    const r = {
      v: 2, seed: d.seed, date: `${p.y}年${p.m}月${p.d}日`, weekday: "日月火水木金土"[p.w], ymd: [p.y, p.m, p.d, p.w],
      bonks: d.bonks, pinches: d.pinches, entered: d.entered, gaveUp: d.gaveUp, awkward: d.awkward, guilt: d.guilt, pigeons: d.pigeons,
      temp: Math.round(d.temp * 10) / 10,
      openRatio: Math.round((d.openTime / DAY) * 1000) / 1000,
      halfRatio: Math.round((d.halfTime / DAY) * 1000) / 1000,
      presses: d.presses,
      holdTime: Math.round(d.holdTime * 100) / 100,
      waited: Math.round(d.waited * 10) / 10,
      verdict: "",
      prints: d.prints.slice(0, 14).map((q) => ({ k: q.k, x: Math.round((0.5 + q.x / 2) * 1000) / 1000, s: q.s, n: q.n, a: q.a, b: q.b })),
      flags: Object.keys(d.flags),
      voice: "",
    }
    r.verdict = verdict(r)
    r.voice = voice(r)
    return r
  }

  function run(bot, seed, first) {
    const d = create({ seed, first, bot, mute: true })
    while (d.phase === "day") step(d, 1 / 120)
    for (let i = 0; i < 480; i++) step(d, 1 / 120)
    return result(d)
  }

  function simulate(bot, days) {
    const verdicts = {}
    const bonks = []
    const temps = []
    for (let seed = 1; seed <= (days || 100); seed++) {
      const r = run(bot || "perfect", seed, false)
      verdicts[r.verdict] = (verdicts[r.verdict] || 0) + 1
      bonks.push(r.bonks)
      temps.push(r.temp)
    }
    const stat = (list) => {
      list.sort((a, b) => a - b)
      return [list[0], list[list.length >> 1], list[list.length - 1]]
    }
    return { verdicts, bonks: stat(bonks), temp: stat(temps) }
  }

  return { DAY, VERDICTS, create, step, setHeld, next, result, verdict, run, simulate, clamp, smooth }
})()
