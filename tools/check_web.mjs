import { spawn } from "node:child_process"
import { randomBytes, createHash } from "node:crypto"
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { resolve, join } from "node:path"
import { parseArgs } from "node:util"
import { setTimeout as pause } from "node:timers/promises"

const { values } = parseArgs({ options: {
  server: { type: "string", default: process.platform === "win32" ? "target/release/magic_server.exe" : "target/release/magic_server" },
  data: { type: "string", default: "data" },
  frontend: { type: "string", default: "app/dist" },
  port: { type: "string", default: "20313" },
} })
const port = Number(values.port)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("Неверный порт проверки")
const base = `http://127.0.0.1:${port}`
const token = randomBytes(16).toString("hex")
const viewerToken = randomBytes(16).toString("hex")
const assert = (value, message) => { if (!value) throw Error(message) }
const sha = async path => createHash("sha256").update(await readFile(path)).digest("hex")
const source = join(resolve(values.data), "world.db")
const sourceHash = await sha(source)
const tempRoot = tmpdir()
await mkdir(tempRoot, { recursive: true })
const runtime = await mkdtemp(join(tempRoot, "magic-web-check-"))
const data = join(runtime, "data")
const workspace = join(runtime, "workspace")
await mkdir(data)
await copyFile(source, join(data, "world.db"))
await symlink(join(resolve(values.data), "grafic"), join(data, "grafic"), process.platform === "win32" ? "junction" : "dir")
const child = spawn(resolve(values.server), ["--bind", `127.0.0.1:${port}`, "--data-dir", data, "--workspace", workspace, "--frontend", resolve(values.frontend)], {
  cwd: resolve("."), env: { ...process.env, MAGIC_EDITOR_WEB_TOKEN: token, MAGIC_EDITOR_VIEWER_TOKEN: viewerToken }, stdio: ["ignore", "ignore", "pipe"],
})
let startupError = ""
child.stderr.on("data", data => { startupError += data })
const exited = new Promise(resolve => child.once("exit", resolve))
child.on("error", error => { startupError += error.message })

async function login(code) {
  const response = await fetch(`${base}/api/v1/session`, { method: "POST", headers: { Origin: base, "Content-Type": "application/json" }, body: JSON.stringify({ token: code }) })
  assert(response.ok, `Вход: HTTP ${response.status}`)
  return { ...await response.json(), cookie: response.headers.get("set-cookie").split(";")[0] }
}
async function command(session, name, args = {}, expected = 200) {
  const response = await fetch(`${base}/api/v1/commands/${name}`, { method: "POST", headers: { Origin: base, "Content-Type": "application/json", Cookie: session.cookie, "X-CSRF-Token": session.csrf }, body: JSON.stringify(args) })
  const data = await response.json()
  assert(response.status === expected, `${name}: HTTP ${response.status}: ${JSON.stringify(data)}`)
  return data
}

let passed = false
try {
  let ready = false
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null || startupError) throw Error(startupError || "Сервер завершился до проверки")
    try { ready = (await fetch(`${base}/api/v1/session`)).ok } catch {}
    if (ready) break
    await pause(50)
  }
  assert(ready, "Сервер проверки не запустился")
  const a = await login(token), b = await login(token), viewer = await login(viewerToken)
  const page = await fetch(base)
  assert(page.ok && (await page.text()).includes("Magic Editor"), "Интерфейс не найден")
  assert((await fetch(`${base}/game-assets/manifest.json`, { headers: { Cookie: a.cookie } })).ok, "Графика не найдена")
  const tables = await command(a, "catalog_tables")
  assert(tables.some(table => table.name === "items"), "Нет каталога предметов")
  const item = (await command(a, "catalog_rows", { table: "items", limit: 1 })).rows[0]
  assert(item?.attributes && !item.jsonError, "Нет предмета для изолированной проверки")
  const edited = await command(a, "catalog_save", { table: "items", id: item.id, attributes: { ...item.attributes, name: "Изолированная проверка", smoke_unknown: { values: [null, "001", 0] } }, baseRevision: item.revision })
  assert(edited.draft && edited.attributes.smoke_unknown.values[1] === "001", "Черновик потерял поле или тип")
  await command(b, "catalog_save", { table: "items", id: item.id, attributes: item.attributes, baseRevision: item.revision }, 409)
  await command(viewer, "catalog_save", { table: "items", id: item.id, attributes: edited.attributes, baseRevision: edited.revision }, 403)
  const restored = await command(a, "catalog_discard", { table: "items", id: item.id, baseRevision: edited.revision })
  assert(!restored.draft && restored.name === item.name, "Отмена черновика не восстановила исходник")
  const questId = "d_rashif_jugle"
  const plan = () => command(a, "quest_plan")
  const stale = await plan()
  await command(viewer, "quest_plan", {}, 403)
  await command(viewer, "quest_export", { revision: stale.revision }, 403)
  const quest = await command(a, "catalog_record", { table: "quests", id: questId })
  await command(a, "catalog_save", {
    table: "quests", id: questId, baseRevision: quest.revision,
    attributes: { ...quest.attributes, expire_minutes: "1440", reward: { ...quest.attributes.reward, money: 2173 } },
  })
  const answer = await command(a, "catalog_record", { table: "dialog_answers", id: "1676" })
  const text = "Хочу научиться жонглировать."
  await command(a, "catalog_save", {
    table: "dialog_answers", id: answer.id, baseRevision: answer.revision,
    attributes: { ...answer.attributes, text },
  })
  const path = await command(viewer, "quest_route", { id: questId })
  assert(path.paths.some(p => p.kind === "give" && p.steps[0].text === text), "Маршрут не учитывает сохранённый ответ")
  await command(a, "quest_export", { revision: stale.revision }, 422)
  const current = await plan()
  assert(current.records.length === 2, "Состав экспорта изменился")
  const snapshot = await command(a, "quest_export", { revision: current.revision })
  assert(snapshot.count === 2 && snapshot.path.endsWith("/world.db"), "Сборка мира не создана")
  assert(await sha(join(workspace, snapshot.path)) !== sourceHash, "Черновики не попали в копию мира")
  const catalog=await command(a,"quest_choices")
  assert(catalog.npcs.some(n=>n.id==="504"),"Рашиф недоступен для новых заданий")
  const project={
    title:"Первый шаг картографа",description:"Открой карту мира.",giver:"504",finisher:"504",
    minLevel:1,previous:"",interval:0,offer:"Есть работёнка?",startText:"Открой карту.",
    answers:[{action:"accept",text:"Беру",reply:""},{action:"more",text:"Что за карта?",reply:"Карта мира."},{action:"exit",text:"Потом",reply:""}],
    turnIn:"Карта открыта",finishText:"Отлично!",claim:"Получить награду",
    objectives:[{kind:"Map",target:"",label:"Открыть карту",count:1}],
    reward:{money:123,exp:5,honour:0,items:[{id:"727",count:1}]}
  }
  project.answers[1].children = [
    {action:"more",text:"А дальше?",reply:"Вернись ко мне.",children:[
      {action:"accept",text:"Ясно, беру",reply:""},
      {action:"exit",text:"Уйти",reply:""}
    ]}
  ]
  project.objectives.push({kind:"Dialog",target:"504",label:"Поговорить с Рашифом",line:"Я разобрался с картой",count:1})
  const input={id:"studio_map",project,revision:""}
  await command(viewer,"quest_save",input,403)
  const stored=await command(a,"quest_save",input)
  await command(b,"quest_save",input,422)
  await command(a,"quest_save",{...input,id:"impossible",project:{...project,answers:[]}},422)
  assert((await command(b,"quest_projects")).some(q=>q.id===stored.id && q.project.title===project.title),"Нет сохранённого квеста")
  const second=await command(a,"quest_save",{id:"studio_second",project:{...project,previous:stored.id},revision:""})
  await command(a,"quest_save",{...stored,project:{...project,previous:second.id}},422)
  await command(a,"quest_delete",stored,422)
  const cast = {...project,title:"Практика",offer:"Начать практику",objectives:[{kind:"AbilityQuest",label:"Удар",target:"1",count:1}]}
  const skill = await command(a,"quest_save",{id:"studio_cast",revision:"",project:cast})
  await command(a,"quest_save",{id:"studio_duplicate",revision:"",project:cast},422)
  const hunt = {...project,title:"Охота",offer:"Отправиться на охоту",objectives:[
    {kind:"CollectHiddenQuest",label:"Поймать бандита",target:"522",monster:"135",probability:100,count:1}
  ]}
  const hidden = await command(a,"quest_save",{id:"studio_hidden",revision:"",project:hunt})
  const release=await command(a,"quest_export",{revision:(await plan()).revision})
  assert(release.count===6,"Не все квесты попали в копию мира")
  await command(a,"quest_delete",hidden)
  await command(a,"quest_delete",skill)
  await command(a,"quest_delete",second)
  await command(a,"quest_delete",stored)
  const facets = await command(a, "catalog_facets", { table: "items", fields: ["quality", "equipment_type"] })
  assert(facets.length === 2, "Фильтры недоступны")
  const rank = await command(a, "catalog_rows", { table: "ranks", filters: { class: "Rank::Achivement" }, limit: 100 })
  assert(rank.rows.every(record => record.effective.class === "Rank::Achivement"), "Достижения смешаны с репутациями")
  const sourceRoom = (await command(a, "list_rooms"))[0]
  const original = await command(a, "load_room", { id: sourceRoom.id })
  const id = await command(a, "new_room_id")
  const room = { ...original.room, id, name: "Изолированный черновик", cells: Array(1369).fill(0), tiles: Array(1369).fill("blank"), subtiles: Array(1369).fill("blank") }
  const saved = await command(a, "save_room", { room, objects: [], baseRevision: null })
  const ancestor = saved.snapshot, left = structuredClone(ancestor), right = structuredClone(ancestor)
  left.room.cells[0] = 2
  right.room.cells[1] = 3
  await command(a, "save_room", { ...left, baseRevision: saved.revision, baseSnapshot: ancestor })
  const merged = await command(b, "save_room", { ...right, baseRevision: saved.revision, baseSnapshot: ancestor })
  assert(merged.snapshot.room.cells[0] === 2 && merged.snapshot.room.cells[1] === 3, "Независимые клетки не объединились")
  right.room.cells[0] = 4
  await command(b, "save_room", { ...right, baseRevision: saved.revision, baseSnapshot: ancestor }, 409)
  await command(viewer, "save_room", { ...merged.snapshot, baseRevision: merged.revision }, 403)
  await command(a, "delete_room", { id, baseRevision: merged.revision })
  assert(await sha(source) === sourceHash && await sha(join(data, "world.db")) === sourceHash, "Исходная база изменилась")
  passed = true
  console.log("Веб-проверка пройдена: вход, графика, каталог, черновики, роли, ревизии, независимые клетки и конфликты. Игровая база не изменена.")
} finally {
  if (child.exitCode === null) child.kill()
  await Promise.race([exited, pause(5000)])
  if (passed) await rm(runtime, { recursive: true, force: true })
  else console.error(`Изолированные данные проверки оставлены: ${runtime}`)
}
