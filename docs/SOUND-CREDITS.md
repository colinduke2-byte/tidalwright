# Sound credits

Every recorded sound the game ships, with its source, author and licence. recordings.js holds the same list (RECORDINGS) and the
game shows it under Settings > Sound > Sound credits. tests/audio/recordings-node.mjs checks that every file in sounds/ has an
entry in both places and that each licence allows use in a commercial game (CC0 1.0, public domain, CC BY 3.0 or 4.0 with the
author credited).

| Sound | File | Author | Licence | Source |
|---|---|---|---|---|

No recordings yet, so every sound is still made in code. What happened on 14 December 2026:

- Wikimedia Commons opened once network access allowed it, but it answered "too many requests" (HTTP 429) to almost every
  page and every file download from the build machine, so the search covered only a few species.
- One recording qualifies and is ready to add once it downloads: laughing gull (Leucophaeus atricilla), "File:Larus_atricilla.ogg"
  by Tony Phillips, CC BY 3.0 Unported, recorded at Chatham, Massachusetts, 1 April 2002, 3.6 s, 27 KB, page
  https://commons.wikimedia.org/wiki/File:Larus_atricilla.ogg (licence checked on that page). It would replace the
  code-made gull laugh (call kind "laugh"), with the credit noting it was trimmed.
- Most bird recordings on Commons for the island species (great kiskadee, bananaquit and others) are CC BY-SA. Share-alike is
  not in the allowed set above, so they were left out. Colin decided on 14 December 2026 to keep the code-made sounds
  rather than allow share-alike recordings.
- xeno-canto's open API has been retired; its new one needs an account and key, so it was skipped.

To add one: put the file in its own folder sounds/<id>/, check its licence on its own page, and add a row here and an entry
in RECORDINGS.
