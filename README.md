<div align="center">

# BodyOS

**A health and fitness memory for your AI assistant.**

Track nutrition, training, sleep and body metrics in plain language. BodyOS keeps your history on your computer, analyses your trends and recommends what to focus on next.

![Node 24+](https://img.shields.io/badge/node-24%2B-3c873a) ![MCP](https://img.shields.io/badge/protocol-MCP-b9481d) ![29 tools](https://img.shields.io/badge/tools-29-444) ![Local data](https://img.shields.io/badge/data-on%20your%20computer-444)

<img src="assets/body-map.png" alt="BodyOS body map showing front, back and side views shaded by weekly training volume, next to a list of muscles" width="820">

</div>

## Contents

[What it does](#what-it-does) · [Quick start](#quick-start) · [Everyday use](#everyday-use) · [Body map](#body-map) · [All tools](#all-tools) · [How it reasons](#how-it-reasons) · [Your data](#your-data) · [Other apps](#other-apps) · [Phone and web](#phone-and-web) · [Development](#development) · [Troubleshooting](#troubleshooting)

## What it does

AI assistants are good at conversation but forget your history. BodyOS is an [MCP](https://modelcontextprotocol.io) server that gives them one: a private database, plus the analysis to make sense of it.

| Area | What you can track | What you get back |
|---|---|---|
| **Nutrition** | Meals, portions, raw or cooked, custom foods, usual meals | Calories, macros, 30+ nutrients, gaps, variety, food swaps |
| **Training** | Sets, reps, weight, RPE, RIR, rest, left and right sides, cardio | Weekly volume per muscle, records, strength trends, stalls |
| **Body** | Weight, body fat, tape measurements, posture, mobility, photos | Trends, goal estimates, composition, before and after |
| **Lifestyle** | Sleep, steps, water, fatigue, soreness, habits | Averages, consistency, days on target |
| **Analyst** | Nothing extra: it reads all of the above | Daily, weekly and monthly reports, and ranked advice |

Because everything lives in one place, you can ask questions that cross areas, such as *"Why is my weight not changing?"* or *"Am I recovering well enough to add volume?"*

## Quick start

You need [Node.js](https://nodejs.org) 24 or newer and Claude Desktop.

**1. Build the extension**

```bash
npm install
npm run pack
```

**2. Install it**

Double-click `dist/bodyos.mcpb` and choose **Install**. If nothing opens, drag the file onto **Settings > Extensions** in Claude Desktop.

**3. Say hello**

Open a new chat and type:

> Set up BodyOS

It asks for a few basics (height, weight, goal, diet, equipment, injuries) and suggests targets for you to accept or change.

## Everyday use

Talk normally, in full sentences or shorthand. Both kg and lb work.

| You say | BodyOS does |
|---|---|
| "Lunch was grilled chicken, a cup of rice and a salad." | Logs the meal and shows the day's calories and protein so far |
| "Save that as my usual lunch." | Lets you log it by name next time |
| "Bench 3x8 at 135 lb, then lat pulldown 3x10 at 110." | Logs the workout and flags any personal record |
| "Slept 11:15 to 6:45, drank 500 ml water." | Works out 7.5 hours and adds to the day's water |
| "I weigh 77.2 kg today." | Logs the weight and updates your trend |
| "Show my body map." | Opens the interactive figure |
| "What should I improve this week?" | Ranks your top priorities with evidence |
| "That was 2 cups of rice, not 1." | Corrects the entry, with undo |

There are also six ready-made prompts: **Set up BodyOS**, **Daily check-in**, **Weekly review**, **Monthly review**, **Plan my next workout** and **Ask about my health data**.

## Body map

<img src="assets/body-map-3d.png" alt="3D body map with the chest selected, showing its weekly sets, main exercises and measurements" width="820">

- **Views:** front, back, side, all together, or a 3D figure you can turn.
- **Colour by:** weekly volume, time since last trained, or change in strength.
- **Periods:** 7, 14, 30 or 90 days.
- **Tap any of 20 muscle groups** for its last 12 weeks, main exercises, left and right balance, soreness and related measurements.

The map opens inside chats that support interactive MCP views. Elsewhere you get a text summary, and apps running on your computer also get an HTML file to open.

*The screenshots use sample data.*

## All tools

Your assistant picks these for you. You never need to name them.

<details>
<summary><b>Show all 29 tools</b></summary>

| Area | Tool | Purpose |
|---|---|---|
| Profile | `get_profile` | Profile, goals, targets, frequent foods |
| | `update_profile` | Save personal details, diet, equipment, limits |
| | `set_goal` | Set a target for weight, nutrients, sleep, steps and more |
| Nutrition | `search_foods` | Find foods, with optional USDA lookup |
| | `save_food` | Add a food from a label or recipe |
| | `log_meal` | Log a meal, or reuse a saved one |
| | `get_nutrition` | Compare intake with targets |
| | `suggest_foods` | Foods rich or low in a nutrient, and swaps |
| Training | `search_exercises` | Find exercises by muscle or equipment |
| | `save_exercise` | Add your own exercise |
| | `log_workout` | Log sets, cardio and effort |
| | `analyze_training` | Volume, balance, stalls, load, readiness |
| | `exercise_progress` | History and records for one exercise |
| | `suggest_training` | What to add, for your equipment |
| Body | `show_body_map` | Interactive body map |
| | `muscle_detail` | Full history of one muscle |
| | `log_body` | Weight, body fat, measurements |
| | `body_progress` | Trends, composition, goal estimate |
| | `log_observation` | Posture, mobility, discomfort |
| | `log_progress_photo` | Record a progress photo |
| | `view_progress_photos` | Compare earliest and latest photos |
| Lifestyle | `log_lifestyle` | Sleep, steps, water, fatigue, habits |
| | `get_lifestyle` | Patterns and consistency |
| Analyst | `health_report` | Day, week or month report |
| | `analyze_health` | Evidence and findings for a question |
| Records | `list_records` | Look up saved entries |
| | `update_record` | Correct an entry |
| | `delete_record` | Delete, after you confirm |
| | `restore_record` | Undo an edit or deletion |

</details>

## How it reasons

BodyOS is built to be honest about what your data can and cannot show. Every finding states its **evidence, period, confidence and limits**.

- **Where food numbers come from.** Each item is marked `verified` (USDA), `user` (from a label) or `estimated`. The 98 built-in foods are typical values, so they count as estimated.
- **Missing is not zero.** If a food has no iron value, BodyOS says it lacks data instead of reporting low iron.
- **Training is not growth.** The map shows work done. Physical change is reported separately, from measurements and photos.
- **Sets per muscle.** A working set counts 1 for main muscles and 0.5 for assisting ones. Warm-up sets and cardio are left out. Weekly ranges are general guides.
- **Strength.** One-rep max is estimated with the Epley formula, from sets of 12 reps or fewer.
- **Maintenance calories.** After two or more weeks of fairly complete logs, this comes from your own intake and weight trend. Before that, it uses the Mifflin-St Jeor formula and says so.
- **Goal dates are ranges,** not promises.
- **Built-in limits.** It refuses calorie goals under 1,000 kcal, underweight targets and implausible entries.

> [!IMPORTANT]
> BodyOS is not a medical device. It does not diagnose, and food records cannot show a deficiency. Reference values are for adults and do not cover pregnancy or illness.

## Your data

Everything is stored in one SQLite file on your computer:

```
<home folder>/.bodyos/
├── bodyos.db        your records
├── body-map.html    last body map shown
└── photos/          progress photos you add
```

- **Private by default.** There is no account or tracking. The only outside request BodyOS makes is a USDA search, which sends the food name.
- **Your AI app sees what it asks for.** Anything BodyOS returns becomes part of that chat.
- **Not encrypted.** Anyone who can open your user folder can read the file.
- **Back it up** by copying the folder while Claude is closed, or export it:

  ```bash
  node dist/bodyos.js export > backup.json
  ```

- **Start fresh** by closing Claude and renaming the folder.

## Other apps

Run `npm run build`, then point the app at `dist/bodyos.js`, using the full path to your copy.

**Claude Code**

```bash
claude mcp add bodyos -- node C:/Desktop/BodyOS/dist/bodyos.js
```

**Codex**, in `~/.codex/config.toml`

```toml
[mcp_servers.bodyos]
command = "node"
args = ["C:/Desktop/BodyOS/dist/bodyos.js"]
```

**Any app with a JSON config**

```json
{
  "mcpServers": {
    "bodyos": { "command": "node", "args": ["C:/Desktop/BodyOS/dist/bodyos.js"] }
  }
}
```

Apps on the same computer share the same records.

## Phone and web

*Optional. Skip this if you only use a desktop app.*

Claude on a phone, claude.ai and ChatGPT reach BodyOS over the internet, so it must run as a web server behind an https address. Tools such as Tailscale Funnel or Cloudflare Tunnel can provide one for port 8787.

Set the variables, run `npm start`, then add `https://your-address/mcp` as a custom connector and sign in with your passphrase.

| Variable | Meaning |
|---|---|
| `BODYOS_PUBLIC_URL` | Your https address, without `/mcp` |
| `BODYOS_PASSPHRASE` | Sign-in passphrase, 12+ characters. Make it long and unique |
| `BODYOS_TOKEN` | Optional fixed token, 24+ characters, for apps that cannot sign in |
| `BODYOS_HOME` | Different data folder |
| `USDA_API_KEY` | Free key for more USDA lookups |
| `PORT`, `HOST` | Default `8787` and `127.0.0.1` |

It works only while that computer is on.

## Development

```mermaid
flowchart LR
  A[AI assistant] <-->|MCP| S[server.ts]
  S --> N[nutrition.ts] & T[training.ts] & B[body.ts]
  N & T & B --> H[analyst.ts]
  N & T & B --> D[(bodyos.db)]
  S -->|body map| U[ui/]
```

```
src/
├── index.ts        command line entry
├── server.ts       tools, resources, prompts
├── http.ts         web server and sign-in
├── db.ts           database and helpers
├── records.ts      list, edit, delete, undo, export
├── nutrition.ts    food logging and analysis
├── training.ts     workouts, volume, strength
├── body.ts         weight, measurements, lifestyle
├── analyst.ts      findings and reports
├── map.ts          body map data
├── data/           foods, exercises, muscles, nutrients
└── ui/             body map view
scripts/
├── build.ts        bundle and package
└── figure.ts       generates the body figure
test/               automated tests and sample data
```

| Command | What it does |
|---|---|
| `npm run build` | Build the server and body map into `dist/` |
| `npm run pack` | Build, then create `dist/bodyos.mcpb` |
| `npm test` | Run all tests (build first) |
| `npm run typecheck` | Check types |
| `npm run figure` | Redraw the body after editing `scripts/figure.ts` |

**Common changes**

- **Add a food or exercise:** add a line to `src/data/foods.ts` or `src/data/exercises.ts`.
- **Change weekly set guides:** edit `src/data/muscles.ts`.
- **Add advice:** add a finding in `src/analyst.ts`, with its evidence and limits.

After changing code, run `npm run pack` and install the new file. Your records are kept.

## Troubleshooting

| Problem | Try this |
|---|---|
| Claude answers without using your records | Add "use BodyOS" and check that the extension is on |
| The extension will not start | Look for a built-in Node.js setting under **Settings > Extensions** and turn it off, so your own Node 24 is used |
| BodyOS appears twice | Keep either the extension or the config entry, not both |
| A food is not found | Ask it to check USDA, or give the label values to save it |
| USDA limit reached | Set a free `USDA_API_KEY` from [FoodData Central](https://fdc.nal.usda.gov/api-guide) |
| The map does not appear | Open `.bodyos/body-map.html` in a browser |

## Credits

Verified food data comes from [USDA FoodData Central](https://fdc.nal.usda.gov), which is in the public domain. Built with the [Model Context Protocol](https://modelcontextprotocol.io) SDK and MCP Apps.

Released under the MIT licence.
