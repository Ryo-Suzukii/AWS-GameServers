"use strict"

// 1 日ぶんの進行（描画なし）。core.js が絵にし、window.__simulate がそのまま回す。
// 時間は 1/120 秒刻みで進める前提。乱数は HG.rng(seed) だけを使う。
const DoorSim = (() => {
  const DAY = 45
  const SNAP = 0.5 / 0.12
  const GLIDE = 0.5 / 0.38
  const CLOSE = 1 / 0.8
  const SIDE = 1.5 // 横切る速さ（ガラスの半分の幅 = 1 として毎秒）
  const DUR = { walker: 2.4, phone: 1.5, runner: 1.0, courier: 3.0, granny: 4.0, kid: 1.6, pigeon: 3.0, mirror: 2.0, manager: 1.6 }
  const SCALE = { granny: 0.8, kid: 0.56 }
  // 初日の順番。時刻は「ガラスに着く（横切る人は正面を通る、立ち止まる人は立ち止まる）」時刻
  const FIRST = [
    ["walker", 2.6], ["passer", 5.2], ["phone", 7.6], ["granny", 10.4],
    ["pigeon", 13.0], ["mirror", 15.0], ["turner", 18.2], ["reader", 20.6], ["passer", 22.0], ["courier", 25.5], ["kid", 28.0],
    ["runner", 30.6], ["walker", 32.4], ["walker", 33.0], ["passer", 34.6], ["phone", 36.2], ["reader", 37.6], ["walker", 39.6], ["runner", 41.2], ["walker", 43.4],
  ]
  const ACTS = [[0, 4], [4, 11], [11, 20]]
  const PAIR = { 12: -0.13, 13: 0.13 }
  // ぶつかったあと、センサーに手を振る場所（ドアの正面をふさがない）
  const SPOTS = [[-0.8, 0.94], [0.8, 0.94], [-0.62, 0.87], [0.62, 0.87]]

  function plan(rng, first) {
    let list = FIRST.map(([kind, at], i) => ({ kind, at, pair: i in PAIR ? PAIR[i] : null, slow: first && i < 3 }))
    if (first) return list
    const out = []
    for (const [a, b] of ACTS) {
      const kinds = rng.shuffle(list.slice(a, b).filter((e) => e.pair === null).map((e) => e.kind))
      let k = 0
      for (let i = a; i < b; i++) out.push({ kind: list[i].pair === null ? kinds[k++] : "walker", at: list[i].at, pair: list[i].pair, slow: false })
    }
    let pairJitter = rng.range(-0.3, 0.3)
    for (const e of out) e.at += e.pair === null ? rng.range(-0.35, 0.35) : pairJitter
    for (let i = 1; i < out.length; i++) {
      const gap = out[i].pair !== null && out[i - 1].pair !== null ? 0.6 : 1.2
      if (out[i].at < out[i - 1].at + gap) out[i].at = out[i - 1].at + gap
    }
    let limit = 43.7
    for (let i = out.length - 1; i >= 0 && out[i].at > limit; i--) {
      out[i].at = limit
      limit -= 1.2
    }
    out[0].at = Math.max(out[0].at, 2.2)
    return out
  }

  function verdict(r) {
    if (r.holdTime < 0.3) return "kabe"
    if (r.presses >= 70) return "kaiten"
    if (r.openRatio >= 0.9) return "ana"
    if (r.halfRatio >= 0.6) return "hanbiraki"
    if (r.pigeons >= 5) return "hato"
    if (r.temp <= 0) return "reitouko"
    if (r.bonks === 0 && r.pinches === 0 && r.gaveUp === 0 && r.temp >= 13) return "honmono"
    if (r.bonks <= 1 && r.pinches <= 1 && r.temp >= 10) return "hobo-jidou"
    if (r.bonks <= 2 && r.temp >= 7.5) return "shudou"
    if (r.bonks >= 4 && r.temp < 7.5) return "tatetsuke"
    if (3 * r.bonks >= 20 - r.temp) return r.bonks <= 3 ? "yaya-kabe" : r.bonks <= 6 ? "hobo-kabe" : "kabe-kaihei"
    return r.temp >= 7.5 ? "yaya-ana" : r.temp >= 3.5 ? "hobo-ana" : "reizouko"
  }
  const MANAGER_VOICE = { kabe: 1, kaiten: 1, ana: 1, hanbiraki: 1, hato: 1, reitouko: 1 }

  function voice(r) {
    const f = (name) => r.flags.includes(name)
    if (MANAGER_VOICE[r.verdict]) return "mgr"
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
    return "normal"
  }

  function create(o = {}) {
    let rng = HG.rng(1)
    let brng = HG.rng(99)
    const s = {
      day: false, done: false, quiet: !!o.quiet, first: false, seed: 0, bot: "",
      t: 0, freeze: 0,
      W: 0, held: false, pressT: -9, relT: -9, soft: false, hang: 0, tapTo: 0, stopT: 0, bounce: 0, opened: false,
      vis: [], prints: [], flags: {}, ev: [], ids: 0, queue: [],
      bonks: 0, pinches: 0, entered: 0, gaveUp: 0, awkward: 0, guilt: 0, pigeons: 0, temp: 20,
      openT: 0, halfT: 0, presses: 0, holdTime: 0, waited: 0, pigeonStage: 0, kounin: false,
    }
    const emit = (type, a) => {
      if (!s.quiet) s.ev.push(a ? Object.assign({ type }, a) : { type })
    }
    const cap = (key, vals, delay) => emit("cap", { key, vals: vals || null, delay: delay || 0 })
    const flag = (name) => {
      s.flags[name] = 1
    }

    // ---- 人を作る ----
    const mk = (kind, at, opt = {}) => {
      const v = {
        id: ++s.ids, kind, at, t0: at, state: "new", st: 0, x: 0, z: 0, sx: 0, tx: 0, zs: 0, ze: 1, dur: 1, prog: 0,
        view: 0, dir: 1, walk: 0, age: 0, scale: SCALE[kind] || 1, real: false, inDoor: false, safe: false, free: !!opt.free,
        gone: false, bonked: false, pinched: false, pause: 0, spot: -1, wait: 0, td: 0.45, will: false, guilt: false, awk: false, pose: "std", bot: -1, group: opt.group || 0,
      }
      const r = rng
      if (kind === "walker" || kind === "phone" || kind === "runner" || kind === "courier" || kind === "manager") {
        v.dur = DUR[kind] * (opt.slow ? 1.15 : 1)
        v.sx = opt.sx !== undefined ? opt.sx : r.range(-0.4, 0.4)
        v.tx = opt.tx !== undefined && opt.tx !== null ? opt.tx : r.range(-0.1, 0.1)
        v.real = true
      } else if (kind === "granny") {
        v.dur = DUR.granny; v.ze = 0.9; v.tx = -0.24; v.sx = r.range(-0.5, -0.1); v.real = true; v.wait = 6; v.td = 0.9; v.safe = true
      } else if (kind === "kid") {
        v.dur = DUR.kid; v.tx = 0.3; v.sx = r.range(0.1, 0.5); v.real = true; v.wait = 3; v.td = 0.5; v.safe = true
      } else if (kind === "pigeon") {
        v.dur = opt.dur || DUR.pigeon; v.ze = 0.97; v.tx = 0.42 + (opt.i || 0) * 0.14; v.sx = v.tx + r.range(-0.25, 0.25); v.wait = 3; v.safe = true
      } else if (kind === "mirror") {
        v.dur = DUR.mirror; v.ze = 0.92; v.tx = -0.3; v.sx = r.range(-0.5, -0.1)
      } else if (kind === "passer") {
        v.dir = r.chance(0.5) ? 1 : -1; v.x = -1.6 * v.dir; v.z = 0.86 + r.range(-0.02, 0.02); v.view = 1; v.t0 = at - 1.6 / SIDE
      } else if (kind === "turner") {
        v.dir = r.chance(0.5) ? 1 : -1; v.x = -1.6 * v.dir; v.z = 0.84; v.view = 1; v.t0 = at - 0.7 - 0.3 - 1.3 / SIDE
      } else if (kind === "reader") {
        v.dir = 1; v.x = -1.6; v.z = 0.84; v.view = 1; v.t0 = at - 2.2 / SIDE; v.will = r.chance(0.5)
      }
      if (v.view === 0) v.t0 = at - v.dur
      if (opt.dancer) {
        v.ze = opt.dancer[1]; v.tx = opt.dancer[0]; v.sx = v.tx * 0.6; v.dancer = true
      }
      s.vis.push(v)
      return v
    }

    const set = (v, state) => {
      v.state = state
      v.st = 0
    }
    const leave = (v, dir) => {
      set(v, "leave")
      v.view = 1
      v.dir = dir || (v.x < 0 ? -1 : 1)
      v.inDoor = false
    }
    const giveUp = (v, key) => {
      if (!v.free) {
        s.gaveUp++
        flag("gave-up")
        cap(key || "cap.gaveup")
      }
      leave(v)
    }

    const enter = (v, how) => {
      set(v, how)
      v.inDoor = true
      v.view = how === "squeeze" ? 1 : 0
      v.dir = 1
      if (v.free) return
      s.entered++
      if (v.guilt) {
        s.guilt++
        flag("guilt")
        cap("cap.guilt")
      } else if (v.bonked) cap("cap.thanks")
      else if (how === "squeeze") cap("cap.shoulder")
      else if (v.kind === "granny") cap("cap.granny")
      else if (s.entered % 3 === 1) cap("cap.welcome")
      emit("enter", { v, how })
    }
    const jam = (v) => {
      set(v, "jam")
      v.inDoor = true
      v.view = 1
      if (!v.free) s.entered++
      flag("boxes")
      cap("cap.boxes")
      emit("boxes", { v })
    }
    const bonk = (v) => {
      set(v, "flat")
      v.bonked = true
      v.z = 1
      s.freeze = 0.12
      let pose = "std"
      if (v.kind === "runner" && s.W === 0) {
        pose = "star"
        if (!v.free) {
          flag("runner-print")
          cap("cap.runner", null, 0.7)
        }
      } else if (v.kind === "phone") {
        pose = "phone"
        if (!v.free) flag("phone-bonk")
      } else if (v.kind === "courier") pose = "boxes"
      v.pose = pose
      let n = 0
      if (!v.free) n = ++s.bonks
      else if (v.kind === "manager") cap("cap.manager", null, 0.35)
      const print = { k: v.kind, pose, x: v.x, s: v.scale, n, t: s.t, id: v.id }
      s.prints.push(print)
      emit("bonk", { v, n, print })
    }
    const contact = (v) => {
      const need = v.kind === "courier" ? 0.9 : 0.5
      if (s.W >= need) return enter(v, "through")
      if (s.W >= 0.15 || s.held) return v.kind === "courier" ? jam(v) : enter(v, "squeeze")
      set(v, "pending")
    }
    const pinch = (v) => {
      v.pinched = true
      v.pause = 0.55
      s.stopT = 0.4
      s.pinches++
      flag("pinch")
      cap("cap.pinch")
      emit("pinch", { v })
    }

    // 近くに、開けてもらうのが当然の客がいるか（いなければ、通行人のために開けたことになる）
    const realNear = () => {
      for (const v of s.vis) {
        if (v.gone || v.state === "new") continue
        if (v.inDoor && v.kind !== "pigeon") return true
        const st = v.state
        if (st === "approach") {
          if (v.real && (1 - v.prog) * v.dur <= 1) return true
        } else if (st === "pending" || st === "dance" || st === "mdance" || st === "comein" || st === "wait2" || st === "step") return true
        else if (st === "wait" && v.kind !== "pigeon") return true
      }
      return false
    }
    const eta = (v) => {
      const st = v.state
      if (v.kind === "granny" || v.kind === "kid" || v.kind === "pigeon" || v.kind === "mirror" || v.kind === "passer" || v.dancer) return -1
      if (st === "approach") return (1 - v.prog) * v.dur
      if (st === "pending") return 0
      if (v.kind === "turner" && st === "pass") return Math.abs(-0.3 * v.dir - v.x) / SIDE + 1.0
      if (st === "look") return 0.3 - v.st + 0.7
      if (v.kind === "reader" && v.will) {
        if (st === "read") return 2.2 - v.st + 0.95
        if (st === "nod") return 0.35 - v.st + 0.6
      }
      return -1
    }
    const toDoor = (v, dur, tx) => {
      set(v, "approach")
      v.view = 0
      v.zs = v.z
      v.ze = 1
      v.sx = v.x
      v.tx = tx
      v.dur = dur
      v.prog = 0
      v.real = true
    }
    const pigeonIn = (v) => {
      set(v, "hopin")
      v.inDoor = true
      if (s.pigeonStage === v.group) {
        // この群れの 1 羽目が入った。次の群れを予約する
        s.pigeonStage++
        flag("pigeon")
        const size = v.group === 0 ? 1 : 2
        if (v.group === 0) cap("cap.pigeon")
        else cap("cap.pigeon2", { n: s.pigeons + size })
        emit("coo")
        if (s.day && v.group < 2) {
          const d = Math.min(8, Math.max(3.2, (43 - s.t) / 2.2))
          if (s.t + d < 44) for (let i = 0; i < 2; i++) s.queue.push({ kind: "pigeon", at: s.t + d + i * 0.25, opt: { group: v.group + 1, i, dur: Math.min(3, d - 0.4) } })
        }
      }
    }

    // ---- 1 人ぶんの進行 ----
    const upd = (v, dt) => {
      v.age += dt
      if (v.pause > 0) {
        v.pause -= dt
        return
      }
      v.st += dt
      switch (v.state) {
        case "approach": {
          v.prog = Math.min(1, v.prog + dt / v.dur)
          v.walk += dt
          const k = v.kind === "mirror" && v.ze < 1 ? 1 - (1 - v.prog) * (1 - v.prog) : v.prog
          v.z = v.zs + (v.ze - v.zs) * k
          v.x = v.sx + (v.tx - v.sx) * k
          if (v.prog < 1) break
          if (v.dancer) set(v, "mdance")
          else if (v.kind === "granny" || v.kind === "pigeon") set(v, "wait")
          else if (v.kind === "kid") {
            set(v, "wait")
            flag("kid-nose")
            const print = { k: "kid", pose: "kid", x: v.x, s: v.scale, n: 0, t: s.t, id: v.id }
            s.prints.push(print)
            emit("nose", { v, print })
          } else if (v.kind === "mirror" && v.ze < 1) set(v, "primp")
          else contact(v)
          break
        }
        case "pending":
          if (s.held || s.W >= 0.15) v.kind === "courier" ? jam(v) : enter(v, "squeeze")
          else if (v.st >= 0.08) bonk(v)
          break
        case "through":
          v.walk += dt
          v.z = 1 + 0.1 * Math.min(1, v.st / v.td)
          v.x += (0 - v.x) * Math.min(1, dt * 6)
          if (v.st >= v.td) {
            v.inDoor = false
            if (v.kind === "manager") {
              v.gone = true
              emit("mgr-in")
            } else set(v, "inside")
          }
          break
        case "squeeze":
          v.walk += dt
          v.z = 1 + 0.1 * Math.min(1, v.st / 0.9)
          v.x += (0 - v.x) * Math.min(1, dt * 6)
          if (v.st >= 0.9) {
            v.inDoor = false
            if (v.kind === "manager") {
              v.gone = true
              emit("mgr-in")
            } else set(v, "inside")
          }
          break
        case "jam":
          v.x += (0 - v.x) * Math.min(1, dt * 6)
          if (v.st >= 0.8) {
            set(v, "through")
            v.view = 0
          }
          break
        case "inside":
          v.walk += dt
          if (v.st >= 1.0) v.gone = true
          break
        case "flat":
          if (v.st >= 0.36) set(v, "slide")
          break
        case "slide":
          if (v.st >= 0.5) set(v, "peel")
          break
        case "peel":
          v.z = 1 - 0.06 * Math.min(1, v.st / 0.3)
          if (v.st >= 0.3) {
            if (v.kind === "manager") {
              set(v, "mdance")
              break
            }
            const used = {}
            for (const o of s.vis) if (!o.gone && o.spot >= 0 && o !== v) used[o.spot] = 1
            let spot = 0
            while (spot < SPOTS.length - 1 && used[spot]) spot++
            v.spot = spot
            v.sx = v.x
            v.zs = v.z
            set(v, "aside")
          }
          break
        case "aside": {
          const k = Math.min(1, v.st / 0.5)
          const e = k * k * (3 - 2 * k)
          v.x = v.sx + (SPOTS[v.spot][0] - v.sx) * e
          v.z = v.zs + (SPOTS[v.spot][1] - v.zs) * e
          v.walk += dt
          if (k >= 1) set(v, "dance")
          break
        }
        case "dance":
          if (v.st > 0.35 && s.W >= 0.5) {
            v.sx = v.x
            v.zs = v.z
            v.spot = -1
            set(v, "comein")
          } else if (v.st >= 2.4) {
            v.spot = -1
            giveUp(v)
          }
          break
        case "mdance":
          if (s.W >= 0.5 && s.day) {
            v.sx = v.x
            v.zs = v.z
            set(v, "comein")
            v.inDoor = true
            if (v.dancer) v.pause = 0.25 + 0.3 * (v.id % 4)
          }
          break
        case "comein": {
          const k = Math.min(1, v.st / 0.4)
          v.x = v.sx + (0.02 - v.sx) * k
          v.z = v.zs + (1 - v.zs) * k
          v.walk += dt
          if (k >= 1) {
            if (s.W >= 0.15 || v.free) enter(v, s.W >= 0.5 || v.free ? "through" : "squeeze")
            else set(v, "wait2")
          }
          break
        }
        case "wait2":
          if (s.W >= 0.15) enter(v, s.W >= 0.5 ? "through" : "squeeze")
          else if (v.st >= 1.2) giveUp(v)
          break
        case "leave":
          v.x += v.dir * 1.3 * dt
          v.walk += dt
          if (Math.abs(v.x) > 1.65) v.gone = true
          break
        case "pass":
          v.x += v.dir * SIDE * dt
          v.walk += dt
          if (v.kind === "passer") {
            if (!v.awk && Math.abs(v.x) < 0.55 && s.W >= 0.5 && !realNear()) {
              v.awk = true
              s.awkward++
              cap("cap.noenter")
              emit("awkward", { v })
              set(v, "bow")
            }
          } else if (v.kind === "turner") {
            if (!v.turned && v.x * v.dir >= -0.3) {
              v.turned = true
              set(v, "look")
            }
          } else if (v.kind === "reader") {
            if (v.x >= 0.6) {
              v.x = 0.6
              set(v, "read")
            }
          }
          if (Math.abs(v.x) > 1.65) v.gone = true
          break
        case "bow":
          if (v.st >= 1.0) {
            if (v.kind === "passer") {
              set(v, "pass")
              v.view = 1
            } else leave(v, -1)
          }
          break
        case "look":
          if (v.st >= 0.3) toDoor(v, 0.7, -0.05 * v.dir)
          break
        case "read":
          if (s.W >= 0.5 && !realNear()) {
            v.guilt = true
            emit("awkward", { v })
            toDoor(v, 0.6, 0.1)
          } else if (v.st >= 2.2) set(v, v.will ? "nod" : "tilt")
          break
        case "nod":
          if (v.st >= 0.35) toDoor(v, 0.6, 0.1)
          break
        case "tilt":
          if (v.st >= 0.45) leave(v, 1)
          break
        case "primp":
          if (s.W >= 0.5 && !realNear()) {
            s.awkward++
            flag("mirror-eye")
            cap("cap.eye")
            emit("awkward", { v })
            set(v, "bow")
          } else if (v.st >= 2.2) {
            flag("mirror-used")
            cap("cap.mirror")
            leave(v, -1)
          }
          break
        case "wait":
          if (v.kind === "pigeon") {
            if (s.W >= 0.3) pigeonIn(v)
            else if (v.st >= v.wait) leave(v, 1)
            else if ((v.st >= 1 && !v.p1) || (v.st >= 2 && !v.p2)) {
              v.p1 ? (v.p2 = true) : (v.p1 = true)
              emit("peck", { v })
            }
            break
          }
          v.wait -= dt
          if (v.kind === "granny") s.waited += dt
          if (s.W >= 0.5) {
            if (v.kind === "granny") {
              v.sx = v.x
              v.zs = v.z
              set(v, "step")
            } else enter(v, "through")
          } else if (v.wait <= 0) giveUp(v, v.kind === "granny" ? "cap.grannyleft" : "cap.kidleft")
          break
        case "step": {
          const k = Math.min(1, v.st / 0.5)
          v.x = v.sx + (-0.06 - v.sx) * k
          v.z = v.zs + (1 - v.zs) * k
          v.walk += dt
          if (k >= 1) {
            if (s.W >= 0.3) enter(v, "through")
            else {
              v.z = 0.97
              set(v, "wait")
            }
          }
          break
        }
        case "hopin":
          v.z = 0.97 + 0.12 * Math.min(1, v.st / 0.5)
          v.x += (0.05 - v.x) * Math.min(1, dt * 5)
          if (v.st >= 0.5) {
            v.gone = true
            v.inDoor = false
            s.pigeons++
          }
          break
      }
    }

    // ---- ドア ----
    const doorStep = (dt) => {
      const prev = s.W
      if (s.stopT > 0) {
        s.stopT -= dt
        if (s.stopT <= 0) s.bounce = 0.6
      } else if (s.bounce) {
        s.W = Math.min(s.bounce, s.W + 4 * dt)
        if (s.W >= s.bounce) {
          s.bounce = 0
          s.hang = 0.2
        }
      } else if (s.held || s.W < s.tapTo) {
        s.W = Math.min(1, s.W + (s.W < 0.5 ? SNAP : GLIDE) * dt)
        if (s.W >= s.tapTo) s.tapTo = 0
      } else if (s.hang > 0) s.hang -= dt
      else if (s.W > 0) {
        let w = s.W - CLOSE * dt
        let guard = 0
        let victim = null
        for (const v of s.vis) {
          if (!v.inDoor || v.gone) continue
          if (v.safe || v.free) guard = Math.max(guard, v.kind === "pigeon" ? 0.3 : 0.5)
          else if (v.pinched || s.soft) guard = Math.max(guard, 0.3)
          else victim = v
        }
        if (victim && w < 0.3) {
          pinch(victim)
          guard = Math.max(guard, 0.3)
        }
        if (guard) w = Math.max(w, Math.min(s.W, guard))
        s.W = Math.max(0, w)
        if (s.W === 0 && prev > 0) emit("shut")
      }
    }

    s.press = () => {
      if (s.held || s.done) return
      s.held = true
      s.pressT = s.t
      s.soft = false
      if (s.day) {
        s.presses++
        if (!s.opened) {
          s.opened = true
          cap("cap.ween")
        }
      }
      emit("press")
    }
    s.release = (soft) => {
      if (!s.held) return
      s.held = false
      s.relT = s.t
      s.soft = !!soft
      s.hang = soft ? 0.3 : 0.12
      if (s.W < 0.35) s.tapTo = 0.35
      emit("release")
    }

    const botWant = () => {
      const b = s.bot
      if (b === "always") return true
      if (b === "never") return false
      if (b === "tap") return s.t % (1 / 1.5) < 0.05
      let want = false
      for (const v of s.vis) {
        if (v.gone || v.state === "new" || v.free) continue
        if (v.bot < 0) v.bot = brng()
        const st = v.state
        const lead = v.kind === "courier" ? 0.55 : b === "novice" && v.bot < 0.3 ? 0.05 : 0.3
        if (v.inDoor && v.kind !== "pigeon") want = true
        else if (st === "approach" && v.real && v.ze === 1 && v.kind !== "kid" && (1 - v.prog) * v.dur <= lead) want = true
        else if (st === "pending" || st === "dance" || st === "comein" || st === "wait2" || st === "step") want = true
        else if (st === "wait" && v.kind !== "pigeon") want = true
        else if (b === "novice" && v.bot > 0.5) {
          if ((v.kind === "passer" && st === "pass" && Math.abs(v.x) < 0.4) || (st === "primp" && v.st < 0.8) || (st === "read" && v.st < 0.8) || (v.kind === "pigeon" && (st === "wait" || st === "hopin"))) want = true
        }
      }
      return want
    }

    // 始業前の場面（店長がぶつかって、センサーに手を振り続ける）
    s.attract = () => {
      const m = mk("manager", 1.6, { free: true, sx: 0.12, tx: 0 })
      m.t0 = -0.35
      set(m, "approach")
      m.prog = 0.35 / 1.95
      m.dur = 1.95
    }
    // 誰もさわらないと、うしろに人が並んで一緒に手を振る
    s.lineUp = () => {
      const spots = [[-0.52, 0.9, "walker"], [0.5, 0.9, "phone"], [-0.2, 0.82, "kid"], [0.24, 0.8, "runner"]]
      spots.forEach(([x, z, kind], i) => {
        const v = mk("walker", s.t + 1.6 + i * 0.5, { free: true, dancer: [x, z] })
        v.kind = kind
        v.scale = SCALE[kind] || 1
        v.t0 = s.t + i * 0.5
        v.dur = 1.6
      })
    }

    s.beginDay = (d) => {
      s.day = true
      s.first = !!d.first
      s.seed = d.seed >>> 0
      s.bot = d.bot || ""
      rng = HG.rng(s.seed)
      brng = HG.rng((s.seed ^ 0x5bd1e995) >>> 0)
      s.t = 0
      s.done = false
      for (const v of s.vis) v.free = true
      for (const e of plan(rng, s.first)) mk(e.kind, e.at, { slow: e.slow, tx: e.pair })
    }

    s.step = (dt) => {
      if (s.done) return
      if (s.freeze > 0) {
        s.freeze -= dt
        return
      }
      if (s.bot && s.day) botWant() ? s.press() : s.release(false)
      s.t += dt
      while (s.queue.length && s.queue[0].at - (s.queue[0].opt.dur || 3) <= s.t) {
        const q = s.queue.shift()
        mk(q.kind, q.at, q.opt)
      }
      doorStep(dt)
      for (let i = 0; i < s.vis.length; i++) {
        const v = s.vis[i]
        if (v.gone) continue
        if (v.state === "new") {
          if (s.t < v.t0) continue
          if (v.view === 1) set(v, "pass")
          else {
            set(v, "approach")
            v.prog = Math.min(0.9, (s.t - v.t0) / v.dur)
          }
        }
        upd(v, dt)
      }
      if (s.vis.length > 40) s.vis = s.vis.filter((v) => !v.gone)
      if (!s.day) return
      if (s.W > 0) s.temp = Math.max(-2, s.temp - 0.6 * s.W * dt)
      else s.temp = Math.min(20, s.temp + 0.25 * dt)
      if (s.W >= 0.5) s.openT += dt
      if (s.W >= 0.15 && s.W < 0.7) s.halfT += dt
      if (s.held) s.holdTime += dt
      if (!s.kounin && s.bonks >= 10 && s.t >= 44.2) {
        s.kounin = true
        flag("kounin")
        cap("cap.kounin")
        emit("kounin")
      }
      if (s.t >= DAY) {
        s.done = true
        s.held = false
      }
    }

    s.next = () => {
      let best = null
      let bestEta = 1e9
      for (const v of s.vis) {
        if (v.gone || v.free || v.state === "new") continue
        const e = eta(v)
        if (e >= 0 && e < bestEta) {
          bestEta = e
          best = v
        }
      }
      if (best) return { id: best.kind, eta: Math.round(bestEta * 1000) / 1000 }
      // まだ画面に出ていない次の客
      for (const v of s.vis) {
        if (v.state !== "new" || v.free || !(v.kind in DUR) || v.kind === "granny" || v.kind === "kid" || v.kind === "pigeon" || v.kind === "mirror") continue
        const e = v.at - s.t
        if (e < bestEta) {
          bestEta = e
          best = v
        }
      }
      return best ? { id: best.kind, eta: Math.round(bestEta * 1000) / 1000 } : null
    }

    s.result = (when) => {
      const r = {
        v: 2, seed: s.seed, date: (when && when.date) || "", weekday: (when && when.weekday) || "", ymd: (when && when.ymd) || null,
        bonks: s.bonks, pinches: s.pinches, entered: s.entered, gaveUp: s.gaveUp, awkward: s.awkward, guilt: s.guilt, pigeons: s.pigeons,
        temp: Math.round(s.temp * 10) / 10,
        openRatio: Math.round((s.openT / DAY) * 1000) / 1000,
        halfRatio: Math.round((s.halfT / DAY) * 1000) / 1000,
        presses: s.presses,
        holdTime: Math.round(s.holdTime * 100) / 100,
        waited: Math.round(s.waited * 10) / 10,
        verdict: "",
        prints: s.prints.filter((p) => p.n > 0).slice(0, 14).map((p) => ({ k: p.k, p: p.pose, x: Math.round(((p.x + 1) / 2) * 1000) / 1000, s: p.s, n: p.n })),
        flags: Object.keys(s.flags),
        voice: "",
      }
      r.verdict = verdict(r)
      r.voice = voice(r)
      return r
    }
    return s
  }

  // 描画なしで何日ぶんも回して、判定のばらつきを見る
  function simulate(bot, days = 200) {
    const verdicts = {}
    const bonks = []
    const temps = []
    for (let i = 1; i <= days; i++) {
      const s = create({ quiet: true })
      s.beginDay({ seed: i * 7919, first: false, bot })
      let guard = 0
      while (!s.done && guard++ < 12000) s.step(1 / 120)
      const r = s.result()
      verdicts[r.verdict] = (verdicts[r.verdict] || 0) + 1
      bonks.push(r.bonks)
      temps.push(r.temp)
    }
    const span = (list) => {
      list.sort((a, b) => a - b)
      return [list[0], list[Math.floor(list.length / 2)], list[list.length - 1]]
    }
    return { verdicts, bonks: span(bonks), temp: span(temps) }
  }

  return { create, verdict, simulate, DAY, STAMPS: ["kabe", "kaiten", "ana", "hanbiraki", "hato", "reitouko", "honmono", "hobo-jidou", "shudou", "tatetsuke", "yaya-kabe", "hobo-kabe", "kabe-kaihei", "yaya-ana", "hobo-ana", "reizouko"] }
})()
