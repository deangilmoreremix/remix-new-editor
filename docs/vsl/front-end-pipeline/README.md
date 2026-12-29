# Front-end VSL build scripts (approved version)

A record of how the approved front-end video was built, to reuse for the other videos.
They are not ready to run from a fresh checkout: they use paths from the original session
(Kokoro voice model, muapi downloads, tour recordings, music) and HyperFrames 0.10.80.

- `opening-audio.py`, `opening-build.py`: the story opening
- `plan.py`, `make.py`: shots, headlines and sections 1-11
- `final.py`: joins the sections and mixes voice, music and effects

The "Pull in its brand" shot is seconds 29-32 of the Find My Brand tour, cropped to
960x540 at x=12,y=60, with the typed address replaced by https://yourbusiness.com.
The rendered video is not stored in the repository.
