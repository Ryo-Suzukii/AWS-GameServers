"use strict"

// 自動ドア（手動）: 1 日ぶんの出来事（描画なし）。同じ seed なら同じ 1 日になる。
// 位置は「x = ガラスの位置での横方向（画面の幅を 1 とする。中央が 0）」「z = 奥行き（0 が遠く、1 がガラス）」。
const DoorSim = (() => {
  const DAY = 45
  const STEP = 1 / 120
  const DUR = { walker: 2.4, phone: 1.5, runner: 1.0, courier: 3.0, granny: 4.0, kid: 1.6, pigeon: 3.0 }
  const COLLIDER = { walker: 1, phone: 1, runner: 1, courier: 1, turner: 1, reader: 1, manager: 1 }
  const PROTECTED = { granny: 1, kid: 1, pigeon: 1 }
  const RANGE = 0.42 // センサーの範囲（破線）の半分の幅
  const LINE_Z = 0.8 // 破線のいちばん奥
  const CROSS_Z = 0.88 // 通行人が横切る奥行き
  const VERDICTS = ["kabe", "kaiten", "ana", "hanbiraki", "hato", "reitouko", "honmono", "hobo-jidou", "shudou", "tatetsuke", "yaya-kabe", "hobo-kabe", "kabe-kaihei", "yaya-ana", "hobo-ana", "reizouko"]

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
  const smooth = (x) => {
    x = clamp(x, 0, 1)
    return x * x * (3 - 2 * x)
  }
  const easeOut = (x) => 1 - (1 - clamp(x, 0, 1)) ** 2

  // ガラスに着く時刻（通行人は範囲に入る時刻、鏡の人は立ち止まる時刻、メニューの人は看板に着く時刻）
  const FIRST = [
    ["walker", 3.0, { slow: 1, lane: -0.03 }],
    ["passer", 5.2, { dir: 1 }],
    ["phone", 7.6, { slow: 1, lane: 0.05 }],
    ["granny", 10.4, { lane: -0.02 }],
    ["pigeon", 13.0, { lane: 0.06 }],
    ["mirror", 15.0, { lane: -0.13 }],
    ["turner", 18.2, { lane: 0.02, dir: 1 }],
    ["reader", 20.6, { enters: true, lane: 0.07 }],
    ["passer", 22.0, { dir: -1 }],
    ["courier", 25.5, { lane: 0 }],
    ["kid", 28.0, { lane: -0.06 }],
    ["runner", 30.6, { lane: 0.04 }],
    ["walker", 32.4, { lane: -0.09 }],
    ["walker", 33.0, { lane: 0.09 }],
    ["passer", 34.6, { dir: 1 }],
    ["phone", 36.2, { lane: -0.04 }],
    ["reader", 37.6, { enters: false, lane: 0.06 }],
    ["walker", 39.6, { lane: 0.1 }],
    ["runner", 41.2, { lane: -0.07 }],
    ["walker", 43.4, { lane: 0.01 }],
  ]

  function makeSchedule(seed, first) {
    if (first) return FIRST.map(([type, at, o]) => ({ type, at, ...o }))
    const r = HG.rng((seed ^ 0x9e3779b9) >>> 0)
    const acts = [
      { slots: [3.0, 5.4, 7.8, 10.4], types: ["walker", "passer", "phone", "granny"] },
      { slots: [13.0, 15.0, 18.2, 20.6, 22.0, 25.5, 28.0], types: ["pigeon", "mirror", "turner", "reader", "passer", "courier", "kid"] },
      { slots: [30.6, 32.4, 33.0, 34.6, 36.2, 37.6, 39.6, 41.2, 43.4], types: ["runner", "walker", "walker", "passer", "phone", "reader", "walker", "runner", "walker"] },
    ]
    const out = []
    acts.forEach((act, ai) => {
      const types = r.shuffle(act.types)
      const swap = (i, j) => {
        const tmp = types[i]
        types[i] = types[j]
        types[j] = tmp
      }
      if (ai === 0) {
        // 最初の枠は、歩いてくるのに時間がかかる人には早すぎる。最初の客はぶつかる可能性のある人にする
        const i = types.findIndex((x) => x === "walker" || x === "phone")
        swap(0, i)
      }
      if (ai === 2) {
        // 最後の枠は、閉店までにガラスに着く人にする
        const last = types.length - 1
        if (types[last] === "reader" || types[last] === "passer") swap(last, types.indexOf("walker"))
      }
      let pairShift = 0
      act.slots.forEach((slot, i) => {
        const pair = ai === 2 && (i === 1 || i === 2)
        let jitter = r.range(-0.25, 0.25)
        if (pair) {
          if (i === 1) pairShift = jitter
          jitter = pairShift
        }
        const type = types[i]
        const o = { type, at: Math.round((slot + jitter) * 100) / 100 }
        o.lane = Math.round(r.range(0.02, 0.12) * (r.chance(0.5) ? 1 : -1) * 1000) / 1000
        if (pair) o.lane = Math.abs(o.lane) * (i === 1 ? -1 : 1)
        o.dir = r.chance(0.5) ? 1 : -1
        if (type === "reader") o.enters = r.chance(0.5)
        if (type === "mirror") o.lane = (r.chance(0.5) ? 1 : -1) * 0.13
        out.push(o)
      })
    })
    return out
  }

  function verdictOf(s) {
    const { bonks, pinches, gaveUp, temp } = s
    if (s.holdTime < 0.3) return "kabe"
    if (s.presses >= 70) return "kaiten"
    if (s.openRatio >= 0.9) return "ana"
    if (s.halfRatio >= 0.6) return "hanbiraki"
    if (s.pigeons >= 5) return "hato"
    if (temp <= 0) return "reitouko"
    if (bonks === 0 && pinches === 0 && gaveUp === 0 && temp >= 13) return "honmono"
    if (bonks <= 1 && pinches <= 1 && temp >= 10) return "hobo-jidou"
    if (bonks <= 2 && temp >= 7.5) return "shudou"
    if (bonks >= 4 && temp < 7.5) return "tatetsuke"
    if (3 * bonks >= 20 - temp) return bonks <= 3 ? "yaya-kabe" : bonks <= 6 ? "hobo-kabe" : "kabe-kaihei"
    return temp >= 7.5 ? "yaya-ana" : temp >= 3.5 ? "hobo-ana" : "reizouko"
  }

  function voiceOf(r) {
    const f = (name) => r.flags.includes(name)
    if (["kabe", "ana", "kaiten", "hanbiraki", "hato", "reitouko"].includes(r.verdict)) return "manager"
    if (f("gave-up")) return "gave-up"
    if (f("phone-bonk")) return "phone"
    if (f("runner-print")) return "runner"
    if (f("pinch")) return "pinch"
    if (r.waited >= 4) return "granny"
    if (f("mirror-used")) return "mirror-used"
    if (f("mirror-eye")) return "mirror-eye"
    if (f("guilt")) return "guilt"
    if (f("pigeon")) return "pigeon"
    if (f("boxes")) return "boxes"
    if (r.temp < 8) return "cold"
    return "plain"
  }

  function create({ seed = 1, first = false, bot = "" } = {}) {
    const S = {
      seed,
      t: 0,
      phase: "day",
      // ドア
      W: 0,
      held: false,
      soft: false,
      hang: 0,
      tapMin: false,
      pinchT: 0,
      bounce: false,
      refuse: 0,
      // 記録
      temp: 20,
      bonks: 0,
      pinches: 0,
      entered: 0,
      gaveUp: 0,
      awkward: 0,
      guilt: 0,
      pigeons: 0,
      presses: 0,
      holdTime: 0,
      openTime: 0,
      halfTime: 0,
      waited: 0,
      flags: [],
      prints: [],
      visitors: [],
      events: [],
      freeze: 0,
      opened: false,
      welcome: 0,
      queue: makeSchedule(seed, first),
      uid: 0,
      bot,
      botRng: HG.rng((seed ^ 0x51ed270b) >>> 0),
      botHold: 0,
      botMiss: 0.2,
      botEarly: 0.15,
      botLinger: 0.5,
      pigeonWave: 0,
      pigeonIn: 0,
    }
    for (const q of S.queue) q.spawn = spawnTime(q)
    S.queue.sort((a, b) => a.spawn - b.spawn)
    return S
  }

  function spawnTime(q) {
    const slow = q.slow ? 1.15 : 1
    switch (q.type) {
      case "passer":
        return q.at - 0.55
      case "turner":
        return q.at - 0.7 - 1.3
      case "mirror":
        return q.at - 1.6
      case "reader":
        return q.at - 1.2
      default:
        return Math.max(0.15, q.at - DUR[q.type] * slow)
    }
  }

  const emit = (S, e, a, b) => S.events.push({ e, a, b })
  const flag = (S, name) => {
    if (!S.flags.includes(name)) S.flags.push(name)
  }

  function spawn(S, q) {
    const type = q.type
    const v = { id: ++S.uid, type, at: q.at, state: "approach", st: 0, age: 0, x: 0, z: 0, lane: q.lane || 0, dir: q.dir || 1, view: "front", p: 0, dur: 1, z0: 0, z1: 1, x0: 0, ease: false, inDoor: false, pinched: false, hold: 0, bonked: false, done: false, enters: !!q.enters, n: 0, group: q.group || 0 }
    const slow = q.slow ? 1.15 : 1
    switch (type) {
      case "passer":
        v.state = "cross"
        v.view = "side"
        v.z = CROSS_Z
        v.x = -v.dir * 0.8
        break
      case "turner":
        v.state = "cross"
        v.view = "side"
        v.z = 0.84
        v.x0 = -v.dir * 0.82
        v.x = v.x0
        break
      case "mirror":
        v.dur = 1.6
        v.z0 = 0.3
        v.z1 = 0.94
        v.ease = true
        v.x0 = v.lane * 1.6
        break
      case "reader":
        v.state = "toBoard"
        v.view = "side"
        v.dir = -1
        v.z = 0.8
        v.x = 0.86
        break
      case "granny":
        v.dur = DUR.granny * slow
        v.z1 = 0.9
        v.x0 = v.lane + 0.2 * (v.lane < 0 ? -1 : 1)
        break
      case "kid":
        v.dur = DUR.kid
        v.z1 = 0.975
        v.x0 = v.lane * 3
        break
      case "pigeon":
        v.dur = DUR.pigeon
        v.z0 = 0.35
        v.z1 = 0.975
        v.x0 = v.lane + 0.25 * (v.lane < 0 ? -1 : 1)
        break
      default:
        v.dur = DUR[type] * slow
        v.x0 = v.lane * 3.2
    }
    if (v.state === "approach") {
      v.dur = Math.min(v.dur, Math.max(0.4, q.at - S.t))
      v.z = v.z0
      v.x = v.x0
    }
    S.visitors.push(v)
    emit(S, "spawn", v)
    return v
  }

  // ガラスに着くまでの秒数（着かない人は Infinity）
  function eta(S, v) {
    switch (v.state) {
      case "approach":
        return v.type === "mirror" ? Infinity : (1 - v.p) * v.dur
      case "cross":
        return v.type === "turner" ? Math.max(0, v.at - S.t) : Infinity
      case "toBoard":
      case "read":
        return v.enters ? Math.max(0, v.at + 2.2 + 0.6 - S.t) : Infinity
      case "nod":
        return 0.3 - v.st + 0.6
      case "grace":
      case "reenter":
        return 0
      default:
        return Infinity
    }
  }

  // 本当の客がドアの近く（1 秒以内）にいるか。いれば、開けても空振りにはならない
  function realNear(S, within = 1.0) {
    for (const v of S.visitors) {
      if (v.inDoor || v.state === "grace" || v.state === "dance" || v.state === "reenter" || v.state === "aside") return true
      if (v.state === "wait" && v.type !== "pigeon") return true
      if (v.type !== "pigeon" && v.type !== "mirror" && eta(S, v) <= within) return true
    }
    return false
  }

  function enter(S, v, state, dur) {
    v.state = state
    v.st = 0
    v.dur = dur
    v.inDoor = true
    v.view = "front"
    v.x0 = v.x
    if (v.type === "pigeon") {
      S.pigeons++
      S.pigeonIn++
      flag(S, "pigeon")
      if (S.pigeons === 1) emit(S, "caption", "cap.pigeon")
      emit(S, "sfx", "coo")
      return
    }
    if (v.type === "manager") {
      emit(S, "caption", "cap.morning")
      emit(S, "sfx", "chime")
      return
    }
    S.entered++
    emit(S, "enter", v)
    if (v.bonked) emit(S, "caption", "cap.thanks")
    else if (state === "squeeze") emit(S, "caption", "cap.squeeze")
    else if (v.guiltIn) emit(S, "caption", "cap.guilt")
    else if (v.type !== "manager" && S.welcome++ % 2 === 0) emit(S, "caption", "cap.welcome")
    emit(S, "sfx", "chime")
  }

  // 体がガラスに届いた
  function arrive(S, v) {
    v.z = 1
    if (v.type === "courier" && !v.bonked) {
      if (S.W >= 0.9) return enter(S, v, "pass", 0.45)
      if (S.W >= 0.15 || S.held || S.tapMin) {
        flag(S, "boxes")
        emit(S, "caption", "cap.boxes")
        emit(S, "boxes", v)
        v.noBoxes = true
        S.entered++
        emit(S, "sfx", "chime")
        v.state = "jam"
        v.st = 0
        v.inDoor = true
        v.x0 = v.x
        return
      }
    } else if (S.W >= 0.5) return enter(S, v, "pass", 0.45)
    else if (S.W >= 0.15 || S.held || S.tapMin) return enter(S, v, "squeeze", 0.9)
    if (v.bonked) {
      // 一度ぶつかった人は、二度はぶつからない。もう少し手を振る
      v.state = "dance"
      v.st = 1.2
      v.x0 = v.x
      v.back = true
      v.forever = v.type === "manager"
      return
    }
    v.state = "grace"
    v.st = 0
  }

  function bonk(S, v) {
    S.bonks++
    v.bonked = true
    v.n = S.bonks
    v.state = "hit"
    v.st = 0
    S.freeze = 0.12
    let k = v.type
    if (v.type === "runner" && S.W <= 0.001) {
      k = "spread"
      flag(S, "runner-print")
      emit(S, "caption", "cap.runner")
    }
    if (v.type === "phone") flag(S, "phone-bonk")
    if (v.type === "turner" || v.type === "reader") k = "walker"
    const print = { k, x: Math.round(clamp(0.5 + v.x / 0.88, 0.08, 0.92) * 1000) / 1000, s: 1, n: S.bonks, id: v.id, on: false }
    v.print = print
    S.prints.push(print)
    emit(S, "bonk", v, print)
    if (S.bonks === 10) flag(S, "kounin")
  }

  function leave(S, v, dir) {
    v.state = "leave"
    v.st = 0
    v.view = "side"
    v.dir = dir || (v.x < 0 ? -1 : 1)
    v.inDoor = false
  }

  function stepVisitor(S, v, dt) {
    v.st += dt
    v.age += dt
    const W = S.W
    switch (v.state) {
      case "approach": {
        v.p = Math.min(1, v.p + dt / v.dur)
        v.z = v.z0 + (v.z1 - v.z0) * (v.ease ? easeOut(v.p) : v.p)
        v.x = v.lane + (v.x0 - v.lane) * (1 - smooth(v.p / 0.7))
        if (v.p < 1) break
        if (v.type === "granny" || v.type === "kid" || v.type === "pigeon") {
          v.state = "wait"
          v.st = 0
          if (v.type === "kid") {
            flag(S, "kid-nose")
            emit(S, "kidprint", v)
          }
        } else if (v.type === "mirror") {
          v.state = "mirror"
          v.st = 0
        } else arrive(S, v)
        break
      }
      case "grace":
        if (S.held || S.tapMin || W >= 0.15) enter(S, v, "squeeze", 0.9)
        else if (v.st >= 0.08) bonk(S, v)
        break
      case "pass":
      case "squeeze": {
        if (v.hold > 0) {
          v.hold -= dt
          v.st -= dt
          break
        }
        const p = clamp(v.st / v.dur, 0, 1)
        v.z = 1 + 0.12 * p
        // すきまの中央に寄る
        const half = Math.max(0, W * 0.19 - 0.07)
        const target = clamp(v.x0, -half, half)
        v.x = v.x0 + (target - v.x0) * smooth(p * 2.2)
        if (p >= 1) {
          v.state = "inside"
          v.st = 0
          v.inDoor = false
        }
        break
      }
      case "jam":
        if (v.st >= 0.8) {
          v.state = "pass"
          v.st = 0
          v.dur = 0.45
        }
        break
      case "inside":
        if (v.st >= 0.9) v.gone = true
        break
      case "hit":
        if (v.st >= 0.42) {
          v.state = "slide"
          v.st = 0
          emit(S, "sfx", "squeak")
        }
        break
      case "slide":
        if (v.st >= 0.5) {
          v.state = "peel"
          v.st = 0
          v.print.on = true
          emit(S, "print", v, v.print)
        }
        break
      case "peel":
        if (v.st >= 0.45) {
          let left = 0
          let right = 0
          for (const o of S.visitors) {
            if (o !== v && (o.state === "dance" || o.state === "aside")) o.side < 0 ? left++ : right++
          }
          // わきに寄る（入口はふさがない）。メニューの看板がある右よりも、左を先に使う
          v.side = v.type === "manager" ? -1 : left <= right ? -1 : 1
          v.asideX = v.side * (0.34 + 0.085 * (v.side < 0 ? left : right))
          v.state = "aside"
          v.st = 0
          v.x0 = v.x
        }
        break
      case "aside": {
        const p = clamp(v.st / 0.35, 0, 1)
        v.x = v.x0 + (v.asideX - v.x0) * smooth(p)
        v.z = 1 - 0.07 * smooth(p)
        if (p >= 1) {
          v.state = "dance"
          v.st = 0
        }
        break
      }
      case "dance":
        if (v.back) {
          // ドアの前から、もう一度わきへ
          const p = clamp((v.st - 1.2) / 0.3, 0, 1)
          v.x = v.x0 + (v.asideX - v.x0) * smooth(p)
          v.z = 1 - 0.07 * smooth(p)
          if (p >= 1) v.back = false
        }
        if (W >= 0.5 && !v.back && !v.locked) {
          v.state = "reenter"
          v.st = 0
          v.x0 = v.x
        } else if (v.st >= 2.4 && !v.forever) {
          S.gaveUp++
          flag(S, "gave-up")
          emit(S, "caption", "cap.gaveup")
          leave(S, v, v.side)
        }
        break
      case "reenter": {
        const p = clamp(v.st / 0.32, 0, 1)
        v.x = v.x0 * (1 - smooth(p))
        v.z = 0.93 + 0.07 * p
        if (p >= 1) arrive(S, v)
        break
      }
      case "wait": {
        // ハトは、人の足もとには入ってこない。だれもいないのに開けて待っているときだけ入る
        let open = W >= 0.5
        if (v.type === "pigeon") {
          v.nerve = S.held && W >= 0.25 && !realNear(S, 1.0) ? (v.nerve || 0) + dt : 0
          open = v.nerve >= 0.35
        }
        if (open) {
          if (v.type === "granny") S.waited = Math.round(v.st * 10) / 10
          enter(S, v, "pass", v.type === "granny" ? 0.8 : 0.6)
          break
        }
        if (v.type === "pigeon" && !v.peck && v.st >= 1.2) {
          v.peck = 1
          emit(S, "sfx", "peck")
        }
        if (v.type === "pigeon" && v.peck === 1 && v.st >= 2.0) {
          v.peck = 2
          emit(S, "sfx", "peck")
        }
        const limit = v.type === "granny" ? 6 : 3
        if (v.st >= limit) {
          if (v.type === "granny") {
            S.waited = 6
            emit(S, "caption", "cap.grannyLeft")
          }
          leave(S, v, v.type === "pigeon" ? (v.lane < 0 ? -1 : 1) : 0)
        }
        break
      }
      case "cross": {
        if (v.type === "turner") {
          const turnAt = v.at - 0.7
          const p = clamp(1 - (turnAt - S.t) / 1.3, 0, 1)
          v.x = v.x0 + (v.lane - v.x0) * p
          v.peek = turnAt - S.t < 0.3
          if (S.t >= turnAt) {
            v.state = "approach"
            v.view = "front"
            v.st = 0
            v.p = 0
            v.dur = Math.max(0.3, v.at - S.t)
            v.z0 = v.z
            v.z1 = 1
            v.x0 = v.x
            v.turned = true
          }
          break
        }
        v.x += v.dir * 0.84 * dt
        const inRange = Math.abs(v.x) < RANGE * 0.8
        if (inRange && !v.done && W >= 0.5 && !realNear(S)) {
          v.done = true
          S.awkward++
          emit(S, "awkward", v)
          emit(S, "caption", "cap.awkward")
          v.state = "bow"
          v.st = 0
        }
        if (Math.abs(v.x) > 0.95) v.gone = true
        break
      }
      case "bow":
        if (v.st >= 0.9) {
          if (v.type === "passer") {
            v.state = "cross"
            v.st = 0
          } else leave(S, v, v.lane < 0 ? -1 : 1)
        }
        break
      case "mirror":
        if (!v.done && W >= 0.5 && !realNear(S)) {
          v.done = true
          S.awkward++
          flag(S, "mirror-eye")
          emit(S, "awkward", v)
          emit(S, "caption", "cap.mirrorEye")
          v.state = "bow"
          v.st = 0
        } else if (v.st >= 2.2) {
          flag(S, "mirror-used")
          emit(S, "caption", "cap.mirrorUsed")
          emit(S, "sparkle", v)
          leave(S, v, v.lane < 0 ? -1 : 1)
        }
        break
      case "toBoard": {
        const p = clamp(v.st / 1.2, 0, 1)
        v.x = 0.86 + (0.6 - 0.86) * p
        if (p >= 1) {
          v.state = "read"
          v.st = 0
        }
        break
      }
      case "read":
        if (W >= 0.5 && !realNear(S)) {
          // 開いたので、入る気はなかったのに入ってくる
          S.guilt++
          flag(S, "guilt")
          emit(S, "awkward", v)
          v.guiltIn = true
          v.enters = true
          v.state = "nod"
          v.st = 0
        } else if (v.st >= 2.2) {
          v.state = v.enters ? "nod" : "tilt"
          v.st = 0
        }
        break
      case "nod":
        if (v.st >= 0.3) {
          v.state = "approach"
          v.view = "front"
          v.st = 0
          v.p = 0
          v.dur = 0.6
          v.z0 = v.z
          v.z1 = 1
          v.x0 = v.x
          v.ease = false
        }
        break
      case "tilt":
        if (v.st >= 0.5) leave(S, v, 1)
        break
      case "leave": {
        const speed = v.type === "granny" ? 0.3 : v.type === "pigeon" ? 0.45 : 0.6
        v.x += v.dir * speed * dt
        v.z += (0.84 - v.z) * Math.min(1, dt * 2)
        if (Math.abs(v.x) > 0.95) v.gone = true
        break
      }
    }
  }

  // ---- ドア ----
  function press(S, soft) {
    if (S.held || S.phase !== "day") return
    S.held = true
    S.soft = false
    S.presses++
    if (S.W < 0.02) emit(S, "sfx", "open")
    if (!S.opened) {
      S.opened = true
      emit(S, "caption", "cap.whirr")
    }
  }

  function release(S, soft) {
    if (!S.held) return
    S.held = false
    S.soft = !!soft
    if (S.W < 0.35) S.tapMin = true
    else S.hang = soft ? 0.3 : 0.12
  }

  // door = { W, held, soft, hang, tapMin, pinchT, bounce }。floor は、いまそれ以上は閉められない開き具合
  function stepDoor(D, dt, floor) {
    const before = D.W
    if (D.pinchT > 0) {
      D.pinchT -= dt
      if (D.pinchT <= 0) D.bounce = true
    } else if (D.bounce) {
      D.W = Math.min(0.6, D.W + dt * 5)
      if (D.W >= 0.6) D.bounce = false
    } else if (D.held || D.tapMin) {
      D.W = Math.min(1, D.W + (D.W < 0.5 ? 0.5 / 0.12 : 0.5 / 0.38) * dt)
      if (!D.held && D.W >= 0.35) {
        D.tapMin = false
        D.hang = D.soft ? 0.3 : 0.12
      }
    } else if (D.hang > 0) D.hang -= dt
    else if (D.W > floor) D.W = Math.max(floor, D.W - dt / 0.8)
    return before
  }

  function step(S, dt) {
    if (S.bot && S.phase === "day") botStep(S, dt)

    // ドアの前にいる人
    let body = null
    let guarded = false
    for (const v of S.visitors) {
      if (!v.inDoor) continue
      if (PROTECTED[v.type]) guarded = true
      else if (!body || !v.pinched) body = v
    }
    // おばあちゃん、子ども、ハトにはドアが閉まらない。はさんだ人にも、うっかり離した指でも、もう一度は閉まらない
    let floor = 0
    if (guarded) floor = 0.55
    else if (body && (body.pinched || S.soft || S.phase !== "day")) floor = 0.3
    const before = stepDoor(S, dt, floor)
    if (before > 0 && S.W <= 0 && floor === 0) emit(S, "shut")
    if (body && !body.pinched && floor === 0 && !S.held && !S.tapMin && !S.bounce && S.pinchT <= 0 && S.hang <= 0 && S.W < 0.3) {
      body.pinched = true
      body.hold = 0.5
      S.W = Math.max(S.W, 0.2)
      S.pinchT = 0.4
      S.pinches++
      flag(S, "pinch")
      emit(S, "pinch", body)
      emit(S, "caption", "cap.pinch")
    }

    if (S.phase === "day") {
      if (S.held) S.holdTime += dt
      if (S.W >= 0.5) S.openTime += dt
      if (S.W >= 0.15 && S.W < 0.7) S.halfTime += dt
    }
    if (S.W > 0) S.temp = Math.max(-2, S.temp - 0.6 * S.W * dt)
    else S.temp = Math.min(20, S.temp + 0.25 * dt)

    if (S.freeze > 0) {
      S.freeze -= dt
      return
    }
    if (S.phase === "day") {
      S.t += dt
      while (S.queue.length && S.queue[0].spawn <= S.t) spawn(S, S.queue.shift())
      // ハトを通すと、あとで仲間を連れてくる
      if (S.pigeonWave === 0 && S.pigeonIn >= 1 && S.t >= 26.6 && S.t < 27) pigeonWave(S, 1)
      if (S.pigeonWave === 1 && S.pigeonIn >= 2 && S.t >= 38.4 && S.t < 39) pigeonWave(S, 2)
    }
    for (const v of S.visitors) stepVisitor(S, v, dt)
    for (let i = S.visitors.length - 1; i >= 0; i--) if (S.visitors[i].gone) S.visitors.splice(i, 1)

    if (S.phase === "day" && S.t >= DAY) close(S)
  }

  function pigeonWave(S, wave) {
    S.pigeonWave = wave
    spawn(S, { type: "pigeon", at: S.t + 3.0, lane: -0.07, group: wave })
    spawn(S, { type: "pigeon", at: S.t + 3.4, lane: 0.09, group: wave })
  }

  function close(S) {
    S.phase = "closing"
    S.t = DAY
    S.held = false
    S.tapMin = false
    S.hang = 0
    for (const v of S.visitors) {
      // 閉店。外にいる人は帰る（数えない）
      if (v.inDoor || v.state === "inside" || v.state === "hit" || v.state === "slide" || v.state === "peel") continue
      if (v.state === "leave") continue
      leave(S, v, v.x < 0 ? -1 : 1)
    }
    emit(S, "close")
  }

  function result(S) {
    const d = HG.day.parts()
    const r = {
      v: 2,
      seed: S.seed,
      date: `${d.y}年${d.m}月${d.d}日`,
      ymd: [d.y, d.m, d.d],
      weekday: "日月火水木金土"[d.w],
      wd: d.w,
      bonks: S.bonks,
      pinches: S.pinches,
      entered: S.entered,
      gaveUp: S.gaveUp,
      awkward: S.awkward,
      guilt: S.guilt,
      pigeons: S.pigeons,
      temp: Math.round(S.temp * 10) / 10,
      openRatio: Math.round((S.openTime / DAY) * 1000) / 1000,
      halfRatio: Math.round((S.halfTime / DAY) * 1000) / 1000,
      presses: S.presses,
      holdTime: Math.round(S.holdTime * 10) / 10,
      waited: S.waited,
      verdict: "",
      prints: S.prints.slice(0, 14).map((p) => ({ k: p.k, x: p.x, s: p.s, n: p.n })),
      flags: S.flags.slice(),
      voice: "",
    }
    if (Object.is(r.temp, -0)) r.temp = 0
    r.verdict = verdictOf({ ...r, holdTime: S.holdTime })
    r.voice = voiceOf(r)
    return r
  }

  // ---- 自動で遊ぶ（テスト用） ----
  function botStep(S, dt) {
    const bot = S.bot
    let want = false
    if (bot === "always") want = true
    else if (bot === "never") want = false
    else if (bot === "tap") want = S.t % (1 / 1.5) < 0.1
    else {
      const novice = bot === "novice"
      for (const v of S.visitors) {
        if (v.inDoor || v.state === "grace" || v.state === "reenter") want = true
        if (v.state === "dance" || v.state === "aside") want = true
        if (v.state === "wait" && v.type !== "pigeon") {
          if (!novice) want = true
          else {
            if (v.botLag === undefined) v.botLag = S.botRng.range(0.3, 2.6)
            if (v.st >= v.botLag) want = true
          }
        }
        if (v.type === "pigeon" && novice && v.state === "wait") {
          if (v.botPick === undefined) v.botPick = S.botRng.chance(0.45)
          if (v.botPick && v.st > 0.8) want = true
        }
        const e = eta(S, v)
        if (e !== Infinity && v.type !== "pigeon" && v.type !== "granny" && v.type !== "kid") {
          let lead = v.type === "courier" ? 0.56 : 0.3
          if (novice) {
            if (v.botLead === undefined) {
              const r = S.botRng()
              // 3 割は 0.25 秒おくれ、ときどき見落とす、ときどき早すぎる
              // 急に曲がる人、走る人、スマホの人は、見落としやすい
              const miss = S.botMiss + (v.type === "turner" ? 0.3 : v.type === "runner" ? 0.2 : v.type === "phone" ? 0.1 : 0)
              v.botLead = r < miss ? -S.botRng.range(0.15, 0.9) : r < miss + 0.3 ? lead - 0.25 : r < miss + 0.3 + S.botEarly ? lead + S.botRng.range(0.3, 1.2) : lead
            }
            lead = v.botLead
          }
          if (e <= lead) want = true
          if (lead < 0 && v.state === "grace") want = false
        }
        if (novice && (v.type === "passer" || v.type === "mirror" || (v.type === "reader" && !v.enters))) {
          // にせものの半分には開けてしまう
          if (v.botPick === undefined) v.botPick = S.botRng.chance(0.5)
          const near = v.type === "passer" ? Math.abs(v.x) < 0.3 : v.state === "mirror" || v.state === "read"
          if (v.botPick && near && v.st > 0.25 && v.st < 1.3) want = true
        }
      }
      if (novice) {
        // 通したあとも、しばらく開けたままにする
        if (want) S.botHold = S.botLinger
        else if (S.botHold > 0) {
          S.botHold -= dt
          want = true
        }
      }
    }
    if (want && !S.held) press(S)
    else if (!want && S.held) release(S)
  }

  function simulate(bot, days = 200, firstDay = false) {
    const verdicts = {}
    const bonks = []
    const temps = []
    const open = []
    for (let d = 0; d < days; d++) {
      const S = create({ seed: 1000 + d * 7919, first: firstDay, bot })
      // 初心者は人によってちがう（慎重な人、開けっぱなしにしがちな人）
      const r = HG.rng(S.seed ^ 0x2545f491)
      S.botMiss = r.range(0.05, 0.7)
      S.botEarly = r.range(0, 0.2)
      S.botLinger = r() < 0.3 ? r.range(0.8, 2.4) : r.range(0.05, 0.5)
      let guard = 0
      while (S.phase === "day" && guard++ < 120 * 80) {
        step(S, STEP)
        S.events.length = 0
      }
      const res = result(S)
      verdicts[res.verdict] = (verdicts[res.verdict] || 0) + 1
      bonks.push(res.bonks)
      temps.push(res.temp)
      open.push(res.openRatio)
    }
    const stat = (list) => {
      const s = list.slice().sort((a, b) => a - b)
      return [s[0], s[Math.floor(s.length / 2)], s[s.length - 1]]
    }
    return { verdicts, bonks: stat(bonks), temp: stat(temps), open: stat(open) }
  }

  return { DAY, STEP, RANGE, LINE_Z, CROSS_Z, VERDICTS, COLLIDER, create, step, stepDoor, press, release, result, eta, realNear, verdictOf, voiceOf, simulate, makeSchedule }
})()
