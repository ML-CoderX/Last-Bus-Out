# Prototype decisions

- Debug signing supports local Android playtests. Web and Android use the same bundled game.
- The pause dialog contains accessibility, audio and logging controls. The Level 1 teaching prompt is nonblocking.
- Artwork uses original Phaser map geometry and HTML controls. Sound comes from a short synthesized tone. Haptics default off.
- On repeat launches, show level selection with locally saved stars. Retry resets the shift while keeping preferences and progression.
- The results delivery target is the level pass threshold. During play, show the next star threshold, capped at the mastery target.

