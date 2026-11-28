# Rock bird voice notes

A Next.js app with two talking characters. Your spoken words appear as text below them.

- **`/`: morphing blob assistant.** A black character that follows your cursor and reacts as you speak. Its shapes and poses come from a reference animation: sphere, thinking dots, pen nib, exclamation mark, egg, hexagon, triangle and rainbow orbits.
- **`/bird`: Rock bird.** Comes from the Figma component *Rock bird • hover + blink*. Its Open, Closed, Pressed and Rebound variants are animated with springs.
- **Speech to text runs locally** in the browser with [Whisper](https://huggingface.co/onnx-community/whisper-base) via [Transformers.js](https://github.com/huggingface/transformers.js) (`@huggingface/transformers`). No Google speech service and no API keys, so it works in Chrome, Edge, Safari, Firefox, Brave and Arc.
- **Understanding your words** (blob page): each phrase is classified locally by [`Xenova/DeBERTa-v3-xsmall-mnli-fever-anli-ling-binary`](https://huggingface.co/Xenova/DeBERTa-v3-xsmall-mnli-fever-anli-ling-binary), a zero-shot NLI model, into greeting, question, excited, thanks, sad, confused, goodbye, make something, or statement.

## Run

Requires Node 20+.

```sh
npm install
npm run dev        # http://localhost:3000
# or a production build
npm run build && npm start
```

The first load downloads the speech model (about 200 MB), then the word model (about 87 MB). The browser caches both, so later loads are fast. Mic access needs `localhost` or HTTPS.

## The blob (`/`)

| You do | The blob does |
|---|---|
| Move the cursor | Eyes track it across the sphere, the body drifts and leans toward it |
| Stop moving the cursor | Holds still and blinks a little more often |
| Tap the blob or press Space | Starts or stops listening: rainbow orbits appear and pulse with your voice |
| Hold the blob or Space | Push to talk |
| Say something | The phrase appears as text, what it was understood as (e.g. `GREETING`) shows under the character, and the blob reacts to it: |
| …a greeting | happy squint with a hop |
| …a question | thinking dots, then big curious eyes |
| …excitement | "!" then a bouncy smile inside the orbits |
| …thanks | a long warm squint |
| …something sad | droops into an egg shape, eyes low |
| …confusion | squints, thinks, glances around |
| …goodbye | shrinks to a dot and pops back |
| …a request to make something | spins up into the triangle with orbits |
| …a plain statement | blue notification badge |

**Copy** and **Clear** sit at the bottom of the page. Users with *reduce motion* turned on get gentler movement.

### Choosing a character

The picker next to Copy/Clear swaps the blob for one of two logo characters: the **round logo** (a disc with an infinity-shaped eye) or the **tail logo** (a round body with a curled tail and two eyes). Your pick is remembered in this browser.

The logos keep their exact outline instead of morphing. They hop, squash, lean and spin on springs, and turn their heads toward the cursor in fake 3D, like the blob: the eyes (split out of the logo's cut-outs) are painted onto a sphere, so they slide across the face, foreshorten toward the rim and tilt near the poles, while the tail logo's tail sits behind the head and swings the other way. The eyes also blink and squint.

Each logo has its own listening look, in the blob's orbit colours:

- **Round logo: eclipse corona.** A ring of rainbow bars grows around the black disc and dances like an audio visualiser with your voice, its colours slowly rotating.
- **Tail logo: sonar ripples.** Rainbow arcs ripple out of its face in the direction it's looking, faster and stronger as you talk (an extra one on every burst of speech), and its tail wags harder the louder you are. They respond to the same input as the blob: listening, voice level, press and hold, and a reaction for each understood intent (a hop for a greeting, a head tilt for a question, a wobble for confusion, a spin for "make something", and so on).

## The bird (`/bird`)

| Action | What happens |
|---|---|
| Tap the bird or press Space | Start or stop recording. The bird squeezes harder on the press that starts it |
| Hold the bird or Space | Push to talk: records while held |
| Move the cursor | Eyes track it, the body drifts and leans toward it |
| Stop moving the cursor | The bird holds still and blinks a little more often |
| Speak | The bird hops and stretches with your voice. Grey preview text turns solid when the phrase is final |

## Project structure

```
app/
  page.tsx              blob assistant (home)
  bird/page.tsx         Rock bird
  layout.tsx, globals.css, icon.svg
components/
  BlobAssistant.tsx     blob page: wires blob, voice engine, messages, copy/clear
  MorphBlob.tsx         <svg> host + imperative handle for the blob animator
  LogoCharacter.tsx     same handle, for the logo characters
  Character.tsx         character list, switcher and picker thumbnails
  MessageList.tsx       spoken messages with live voice preview
  VoiceBird.tsx         bird page
  Bird.tsx, Transcript.tsx, TranscriptControls.tsx
lib/
  blob/shapes.ts        body silhouettes as radii at 128 angles (morph = interpolate)
  blob/poses.ts         named poses read off the reference animation
  blob/eyes.ts          eyes projected onto a 3D sphere
  blob/orbits.ts        rainbow ribbons split into behind/in-front halves
  blob/BlobAnimator.ts  springs + SVG drawing
  blob/InteractiveBlob.ts  cursor, blink, listening state, reactions
  characters/logos.ts  logo outlines + eyes, split from the supplied SVGs
  characters/LogoAnimator.ts  springs, cursor, blink and reactions for a logo
  characters/headTurn.ts  3D head turn: eyes on a sphere, tail behind the head
  characters/listenEffects.ts  listening looks: corona (round) and ripples (tail)
  intent/intents.ts     intent labels + picker for zero-shot results
  intent/IntentClassifier.ts  page-side client for the intent worker
  bird/geometry.ts, bird/BirdAnimator.ts
  voice/VoiceEngine.ts  voice activity detection, phrase queue, worker messaging
  voice/audio.ts, voice/messages.ts
workers/
  whisper.worker.ts     Whisper model running in a Web Worker
  intent.worker.ts      DeBERTa zero-shot intent model in its own worker
```

Both characters animate outside React state: the animators write SVG attributes each frame, so animation never causes re-renders.

To change the language, set `LANGUAGE` in `workers/whisper.worker.ts` (for example `'hindi'`, or `undefined` to auto-detect).
