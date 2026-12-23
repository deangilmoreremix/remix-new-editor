# Produce Voice-Overs, Music and Sound Effects for Your Videos

> Choose the right model in Audio Studio to generate narration, a short jingle or sound effects, then download clean files for your edit.

**Track:** Video Studios  
**Time:** ~35 minutes  
**Prerequisites:** None

## The Problem

Your videos look decent but sound amateur. Royalty-free music never fits, a voice artist for every revision is slow, and effects are scattered across sites. You need narration, a music bed and a few effects in one afternoon.

## The Concept

- The form changes with the model: music models show Style and Duration, speech models show voices, effect models take short descriptions.
- For speech the prompt is the words spoken, so write numbers and acronyms the way you want them said.
- For music, put genre, mood, tempo and instruments in the prompt.
- There are no tone, emotion or pitch controls, so write delivery into the prompt or use Eleven v4 or Gemini TTS.
- Edit tools like Add Vocals or Voice Cloning need an input track (MP3, WAV, M4A up to 20MB).
- The built-in Audio Editor is basic; download and mix in Timeline Studio, since history is browser-only.

## Do It

### Step 1: Pick a speech model and write the script

Choose Minimax Speech HD or Eleven v4 in the model selector, paste your script into Prompt, pick a Voice and click 'Generate Audio'.

* *Example:* Welcome to Harbor Bakery. We open at seven every morning.
* *You should see:* A waveform player shows your narration.

### Step 2: Fix pronunciation in the script

Listen for mispronounced names or numbers, respell them the way they should sound, regenerate and press 'Download Audio'.

* *Example:* Write numbers and acronyms as spoken
* *You should see:* You have a clean take downloaded.

### Step 3: Generate a music bed

Switch to Suno Create Music and describe genre, mood, tempo and instruments. Pick a Style and Duration, then generate.

* *Example:* calm lo-fi beat with soft piano, 80 bpm; Ambient; 60s
* *You should see:* A music track plays in the waveform player.

### Step 4: Add a sound effect

Choose Suno Generate Sounds, type a short description and toggle Loop if you need a loopable sound. Then generate and download.

* *Example:* A car passing by
* *You should see:* A short effect appears in the player.

### Step 5: Name files and mix them

Name each download by purpose and mix them in Timeline Studio. The built-in Audio Editor only does quick trim and fade, so keep it for small tweaks.

* *Example:* vo-intro, bed-lofi, sfx-car
* *You should see:* Three labelled files ready for your editor.

## Launch It

- Sell a bundle: voice-over, music bed and two or three effects as separate files.
- Create 15 to 30 second intros and jingles for podcasts and channels, with two style options.
- Produce consistent narration for a talking avatar series.
- Clone a voice only with the owner's clear permission, on record.

## Exercises

- Easy: generate a 15 second voice-over from a 3 sentence script. Success: a clear file with every word pronounced correctly.
- Medium: generate a 30 second music bed naming genre, mood, tempo and instruments. Success: a download and one note on how Style changed it.
- Hard: make a voice-over, music bed and two effects for a 30 second video and mix them in Timeline Studio. Success: the voice stays clear over the music.

---

## Reference

## What it is

Audio Studio is one form for several kinds of audio. You choose a model, type a prompt, set the controls the model offers, and click 'Generate Audio'. Examples of models are Suno for songs, MiniMax, ElevenLabs, Gemini or Fish Audio for speech, Lyria or MiniMax Music for music, and Suno Generate Sounds or MM Audio for sound effects.

The form changes with the model. Music models show a Style list, and speech models show a Voice list. Many newer models show their own controls, such as voice, lyrics, tempo and reference audio. These controls are built from the model's options.

Generated tracks appear in a waveform player with play, mute, volume, a Download Audio button and an Audio Editor panel. They are also kept in a history grid. You can drag an audio file onto the page to use as a reference input for models that accept audio.

**Best for:** Creators who need background music, a voice-over, a song, or sound effects for videos, and beginners who want to try several audio models from one place.

## When to use it

- You need background music or a full song for a video.
- You need a narration or voice-over from written text (text-to-speech).
- You need sound effects or ambience.
- You want to clone a voice, extend, remix or add vocals/instrumentals to an existing track using the Suno or MiniMax tools.
- You need an audio file to feed into Lip Sync Studio or Avatar Studio.

## Key features

- Model picker with search and provider filter covering music, speech, voice cloning and sound-effect models.
- Prompt box: 'Describe the music or speech you want to generate...'.
- Style list for music models: Pop, Rock, Electronic, Classical, Jazz, Hip Hop, Ambient.
- Duration buttons: 15s, 30s, 60s, 120s.
- Voice list for MiniMax speech models: Female 1, Male Qingse.
- Tone list (Neutral, Cheerful, Serious, Excited, Calm, Empathetic, Warm, Authoritative): shown only for a model whose settings include a tone field. No current model has one.
- Emotion list (None, Happy, Sad, Angry, Surprised, Fearful, Disgusted, Neutral): shown only for a model whose settings include an emotion field. No current model has one.
- Speed slider (0.5x to 2.0x) for speech models. A Pitch slider appears only for a model whose settings include a pitch field; for speech models without one, the studio shows a hint to describe the delivery in the prompt.
- Model-specific controls built from each model's options: toggles, dropdowns, sliders, audio uploaders.
- Reference attachments: upload an audio track (or drop an audio file on the page).
- Waveform player with Play, Mute, Volume, time display and 'Download Audio'.
- Audio Editor with Trim and End sliders, Fade In, Fade Out, Apply Edits and Reset.
- History grid of your last 30 results and recovery of jobs still running after a page reload.
- Thumbnail button (square cover art), more-tools menu (GTM Boost, Recipes, Prompts) and Personalize.
- Generate Audio button with sign-in, prompt check and a 'Generating...' overlay.
- More tools menu: GTM Boost, Recipes and Prompts to fill the prompt box.
- Personalize: fill {{placeholders}} in the prompt from a chosen contact.
- Thumbnail button: make square cover art for your tracks.
- Attachment toolbar: IMAGE, VIDEO and AUDIO references, with Clear on uploaded tracks.
- Click a history card to reopen that track; results are also saved to the library.
- MiniMax H3 Example Styles rail with Create This Style.

## Modes

- **Music**: Generates songs or instrumentals from a description, with optional Style and Duration. Use it for: Background music, jingles, songs.
- **Speech**: Turns your text into spoken audio with a chosen voice. Use it for: Voice-overs and narration.
- **Voice cloning**: Models Minimax Voice Clone and Suno Voice Cloning create a voice from an audio sample. Use it for: Reusing a consistent voice.
- **Sound effects**: Suno Generate Sounds and MM Audio V2 create effects and ambience from a description. Use it for: Foley, impacts, ambience.

## Every feature, one by one

### Model selector

Pick the audio model at the top of the page. The default is the first model in the list, Minimax Speech Turbo. Your last selected model and form values are remembered in this browser.

**Why use it:** Different models are built for songs, speech, sound effects or voice cloning.

**You need:** None.

**Watch out:** Switching model clears model-specific options (they reset).

### Prompt

The text for the model: a description of the music, or the actual words to speak for speech models.

**Why use it:** It is the main instruction for generation.

**You need:** Required for models that use a prompt. If empty: 'Please enter a prompt for this model.'

**Watch out:** Some models limit length: ElevenLabs v4 up to 2,000 characters, Lyria models up to 2,000 characters, Suno Generate Sounds up to 500 characters. The box is hidden for voice-clone models that take no prompt.

### Style (music)

A dropdown with 'Select a style' plus Pop, Rock, Electronic, Classical, Jazz, Hip Hop, Ambient. Shown for music models and models flagged as supporting styles.

**Why use it:** Quickly steer the genre.

**You need:** Optional.

**Watch out:** Only visible for music-type or style-supporting models.

### Duration

Buttons 15s, 30s, 60s and 120s (30s is the default). The value is sent for music and other non-speech models.

**Why use it:** Choose how long the track should be.

**You need:** Optional.

**Watch out:** Some models decide length themselves; for example Lyria 3 is described as producing clips up to 30 seconds. The button row is always visible but is not sent for MiniMax speech models.

### Voice and Speed (speech)

For MiniMax speech models (type tts) you get a Voice list (Female 1, Male Qingse) and a Speed slider from 0.5x to 2.0x. Some speech models, such as ElevenLabs Turbo 2.5, show their own Speed setting in the model options instead.

**Why use it:** Adjust how a narrator sounds.

**You need:** Optional (defaults: Female 1, 1.0x).

**Watch out:** Tone, Emotion and Pitch controls appear only for a model that has those fields, and are then sent. None of the current models do, so speech models show a hint instead: describe the delivery in your prompt (for example 'in a warm, slow, cheerful voice').

### Model-specific controls

Newer models show their own options right under the prompt. ElevenLabs has 'Voice' (voice_daniel, voice_liam). Suno has 'Loop', 'Sound Tempo' and 'Sound Key', plus vocal gender and style weight. MiniMax Music has lyrics and an instrumental toggle. Gemini TTS has speaker and scene settings.

**Why use it:** Get the most out of that particular model.

**You need:** Depends on the model.

**Watch out:** Options and limits come from each model; read the small help text under each control.

### Audio upload and drag and drop

Models that need audio (for example Suno Add Vocals, Add Instrumental, Voice Cloning, Mashup) show an 'Upload audio track' area ('MP3, WAV, M4A up to 20MB'). Mashup shows up to 2 tracks. You can also use the attachment toolbar or drop an audio file anywhere on the page ('Drop audio to use as input').

**Why use it:** Remix, extend, clone or add vocals to existing audio.

**You need:** Only for models that need audio.

**Watch out:** Own check: files over 20MB are rejected with 'Audio file exceeds 20MB limit.' The shared upload adapter may apply a stricter limit and show its own message. Dropping a non-audio file shows 'Drop an audio file (mp3, wav, m4a…)'.

### Waveform player and Audio Editor

After generation you see a waveform with Play, Mute, Volume and 'Download Audio'. Below it the Audio Editor offers Trim and End sliders (percent), Fade In, Fade Out, Apply Edits and Reset.

**Why use it:** Preview and make quick edits.

**You need:** A finished track.

**Watch out:** Applying edits shows the toast 'Audio edits applied (trim/fade simulation)', which indicates the editor is a simple preview-style tool; use Timeline Studio or Workbench for real editing.

### History and job recovery

Results are added to a history grid (up to 30). If you reload while a job runs, the studio recovers it and shows 'Recovered a generation that finished while you were away'.

**Why use it:** Do not lose long jobs.

**You need:** None.

**Watch out:** Stored locally in this browser.

### Generate Audio button

The 'Generate Audio' button starts the job. While it runs the button reads 'Generating...' and a 'Generating audio...' overlay covers the page. Before it starts, the studio checks that you are signed in with an active plan; if the model uses a prompt and the box is empty you get 'Please enter a prompt for this model.'. On success the toast 'Audio generated successfully!' appears and the track shows in the waveform player.

**Why use it:** One click to run the chosen model with every setting you have filled in.

**You need:** A prompt (for models that use one) and, for models that need it, an uploaded audio track.

**Watch out:** Needs sign-in and credits; if you are not signed in the sign-in window opens and the generation continues after you sign in. Some models have no prompt box and do not need one. There is no cancel button while it runs.

### Prompt tools menu (More tools)

The three-dot 'More tools' menu next to the prompt box has three items.

'GTM Boost' opens a prompt helper seeded with your current text and writes the result into the prompt box. 'Recipes' opens the recipe picker for the audio studio. 'Prompts' opens the prompt gallery, and choosing a prompt fills the prompt box.

**Why use it:** Get a ready-made or improved prompt instead of starting from a blank box.

**You need:** None.

**Watch out:** Only fills or replaces the prompt text; you still click Generate Audio. Hidden for models that have no prompt.

### Personalize

The 'Personalize' button opens the personalization window (contact finder). When a contact is selected, placeholders such as {{firstName}} written in your prompt are replaced with that contact's details when you generate.

**Why use it:** Make a personalized voice message or jingle for a specific person without retyping the text.

**You need:** A selected contact and a prompt that uses placeholders.

**Watch out:** Placeholders are replaced only at generation time; the prompt box keeps the placeholder text.

### Thumbnail (cover art)

The '🖼 Thumbnail' button opens the thumbnail maker for this studio with a square 1:1 format for audio cover art. Applying an image saves it as this studio's custom thumbnail in your browser; Clear removes it.

**Why use it:** Give your tracks square cover art for players and social posts.

**You need:** None.

**Watch out:** The thumbnail is stored in this browser only and is not part of the audio file.

### Reference attachments (IMAGE, VIDEO, AUDIO)

Under the prompt box a toolbar has IMAGE, VIDEO and AUDIO buttons. Each opens a file picker (IMAGE and VIDEO accept several files) or accepts files dropped on it; a 'Reference uploaded' toast confirms. The audio file is sent as the audio input, the images as reference images and the videos as reference videos. Uploaded audio tracks inside a model's own controls have a 'Clear' button to remove them.

**Why use it:** Provide source material for models that clone, extend or remix existing sound.

**You need:** A file. Audio uploads are limited to 20MB.

**Watch out:** Only models that understand the reference use it. An audio attachment needs sign-in. Failed uploads show the upload error message.

### Reopen a past result

The 'Generation History' grid shows one card per result with the model name and the prompt or title. Clicking a card loads that track into the waveform player and the Audio Editor. Every new result is also added to your shared library so you can send it on to the Workbench.

**Why use it:** Compare takes and return to an earlier track without regenerating.

**You need:** At least one finished generation.

**Watch out:** The grid keeps the last 30 results in this browser.

### MiniMax H3 Example Styles

At the bottom of the page a rail called 'MiniMax H3 Example Styles' ('Examples for this studio - click any clip, or create in this style') shows demo clips. A clip opens a detail window with a 'Create This Style' button that opens this studio pre-filled with that style.

**Why use it:** Hear what the models can do and start from a working example.

**You need:** None.

**Watch out:** Only appears when example styles exist for this studio.

## How to use it

1. Pick an audio model.
2. Write a prompt (description for music or the words to speak for speech).
3. Set style, duration, voice or other options.
4. Upload reference audio if the model asks for it.
5. Click Generate Audio.
6. Play the result and click Download Audio.

## Inputs

- **Prompt**: Music description or the text to be spoken.
- **Style** (optional): Genre choice for music models.
- **Duration** (optional): 15s, 30s, 60s or 120s.
- **Voice** (optional): Female 1 or Male Qingse for MiniMax speech models. Other speech models offer their own voice list in the model options.
- **Speed** (optional): Slider 0.5x to 2.0x in 0.1 steps, default 1.0x, for speech models.
- **Upload audio track** (optional): An audio file for models that edit, clone or extend audio.

## What you get

- An audio file (shown in a waveform player)
- Downloadable file through 'Download Audio'
- A history entry in this browser (up to 30)
- Optional cover thumbnail (square) if you made one

## Example workflows

### Voice-over for a video

1. Choose Minimax Speech HD or Eleven v4.
2. Paste your script in Prompt.
3. Pick a Voice.
4. Click Generate Audio.
5. Download Audio and add it to a video in Timeline Studio.

### Background music

1. Choose Suno Create Music.
2. Write 'calm lo-fi beat with soft piano' as the prompt.
3. Pick Style: Ambient or Electronic.
4. Choose Duration 60s.
5. Click Generate Audio and download.

### Sound effect

1. Choose Suno Generate Sounds.
2. Type 'A car passing by'.
3. Toggle Loop if you need a loopable sound.
4. Generate and download.

## Use cases

### Narration for a talking avatar

Create speech, then animate a face to it.

1. Generate speech in Audio Studio and download it.
2. Open Lip Sync Studio (#/lipsync) or Avatar Studio (#/avatar).
3. Upload the portrait and the audio file.

**Result:** A talking-head video.

### Short jingle

A 15 to 30 second music clip for intros.

1. Choose a music model.
2. Describe mood and instruments.
3. Pick Duration 15s or 30s.
4. Generate.

**Result:** A short music clip.

## Limits to know about

- **No tone, emotion or pitch controls**: You cannot dial in tone, emotion or pitch with a control; the studio shows a hint instead. Workaround: Put the desired delivery in the prompt text (for example 'in a calm, warm voice'), or choose a model with its own expressive settings (for example Eleven v4 or Gemini TTS).
- **Fixed duration buttons**: You cannot enter an exact length such as 45 seconds. Workaround: Generate the nearest length and trim in the Audio Editor or Timeline Studio.
- **Basic editor**: Trim and fade are simple. Workaround: Download and edit in Timeline Studio (#/timeline) or Workbench (#/workbench).

## Troubleshooting

- **My model has different controls than another model** Why: The form is built from each model's options. Fix: Read the control labels and help text for your model.
- **A model needs an audio upload but I only have text** Why: Edit tools like Add Vocals, Add Instrumental, Voice Cloning and Mashup need an input track. Fix: Generate a track first with Suno Create Music, download it, then upload it.
- **My settings were remembered from last time** Why: The studio saves your model, prompt and options in this browser. Fix: Change them in the form or clear the prompt.

## FAQ

**Can Audio Studio make songs with lyrics?**

Yes, with models such as Suno Create Music and MiniMax Music 3.0 (which has a lyrics option). Describe the song or enter lyrics where the model provides a lyrics field.

**Which model is the default?**

The first in the list, Minimax Speech Turbo, unless the studio restored a previously used model.

**How long can the audio be?**

The Duration buttons offer 15s, 30s, 60s and 120s, but each model decides what it can really produce; for example Lyria 3 is described as clips up to 30 seconds.

**Can I clone a voice?**

Yes, with Minimax Voice Clone or Suno Voice Cloning by uploading an audio sample. Make sure you have permission to use the voice.

**Is there a Tone, Emotion or Pitch control?**

Only for a model that has those settings, and none of the current models do, so the studio shows a hint instead. Describe the delivery in your prompt, or use a model with expressive settings such as Eleven v4 or Gemini TTS.

**Where do I use the audio I make?**

Download it, then upload it to Lip Sync Studio, Avatar Studio, Timeline Studio or Render Studio.

## Tips

- Be specific with music genres and moods.
- Use SSML tags for advanced speech control (where the chosen speech model supports them).
- Combine multiple sound effects for ambience.
- Write numbers and acronyms the way you want them spoken.
- Download your favorite results; history is only stored in this browser.
- Test with a short prompt and duration first.
- Put genre, mood, tempo and instruments in the prompt for music.
- Use separate generations for narration and music and mix them in a timeline.
- Use a stricter, shorter script for clearer speech.

## Related studios

- **Lip Sync Studio**: Uses your audio to animate a face. Move there when: After you have a voice track.
- **Avatar Studio**: Uses your audio for talking avatars. Move there when: After you have a voice track.
- **Video Studio**: Generates video, some models with audio. Move there when: When you want visuals as well as sound.
- **Timeline Editor**: Places audio on a timeline with video. Move there when: When you need to mix voice and music with footage.
- **Video Render**: Export and finish a generated video with presets and format options.
- **Animation Agent**: Describe an animation and the agent writes, previews and renders it as an MP4.
