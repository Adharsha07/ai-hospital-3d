# Inside an AI Hospital

**Open it:** https://adharsha07.github.io/ai-hospital-3d/

![The hospital in 3D](public/og.png)

How an AI system works, shown as a hospital in 3D. Type a question and follow it as a capsule through a pneumatic tube, room by room: who asks, the front door, the router, the specialists, the data and AI models, the safety checks, and the back room where the AI is marked. Every room, box, step and term is explained twice: in plain words and in technical terms.

It grew out of the hospital example of the [AI Architecture Explorer](https://adharsha07.github.io/Adharsha07/), which shows this system and three others as flat maps.

All data is fictional and everything runs in your browser. No AI service is contacted.

**Ride along in 3D** shows the same trip over the whole screen, from inside the tube, with what happens in every room.

## Run it

```bash
npm install
npm run dev
npm test                 # unit tests
npm run build            # type check and build into dist/
node scripts/verify.cjs http://localhost:4173/   # browser checks against `npm run preview` (needs Playwright)
```

## How the 3D works

- It is evening: the building stands in front of the town (`Town.tsx`) with its lights on, and rooms that a question does not reach go dark. The light of the lamps, the shadow under things and the shine of the floor are painted into the walls and floors in `shell.ts`, so they cost a phone nothing.
- In the ride the floors and the stones mirror the rooms: the hospital is drawn a second time, upside down. That costs time, so it is the first thing a slow device leaves out.
- People are people and AI is always a robot, so you can see who does what. Only the specialist that gets the question moves, and the front door stays shut when a question is refused.
- `src/ui/hospital/scene.ts` draws the building with three.js, `rooms.ts` furnishes and moves the rooms, and `kit.ts` makes the furniture, people and robots. One unit is one CSS pixel, and the front of the building lies exactly on the page, so every room is an ordinary button with ordinary text in front of the drawing. The camera only moves behind that plane.
- `src/ui/hospital/Hospital.tsx` measures the rooms from the page layout and loads the 3D code after the page is there.
- `src/ui/hospital/rideScene.ts` is the ride: the same rooms (`shell.ts`) stand around a courtyard and the camera travels with the capsule, inside the tube. `Ride.tsx` holds its text, buttons and pace.
- People and robots breathe, blink and work while they are on the screen; "Stop motion" ends that, and slow devices leave it out.
- Otherwise nothing is drawn while nothing moves. With "reduce motion" switched on the building holds still, and without WebGL the same rooms are shown flat.
- The way a question takes is computed by the same functions as the rest of the site (`src/architectures/healthcareAsk.ts`).

## The system map

`src/ui/Diagram.tsx` draws the map as the floor plan of the same hospital at night. Rooms have the colours of the first page, and their lights are on while something in them matters. A broken wall marks a zone outside the hospital's control. The connections are glass tubes, drawn in one layer under the lines so that tubes that meet run into each other. `Grounds.tsx` holds the decoration in the gaps of the plan, and the faces of the people who ask.

Rules of thumb: `core/`, `data/` and `sim/` never import from `ui/`; texts live in `src/architectures/`.
