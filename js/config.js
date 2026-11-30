// myRock settings. Edit these values, nothing else needs to change.
window.MYROCK_CONFIG = {
  // LAUNCH DAY. Until this moment visitors see the "Loading Malta" countdown.
  // To see the real app before launch, open myrockmalta.com/?preview=1 (and ?preview=0 to switch back).
  // To switch the countdown off, set this to "".
  launchAt: "2026-12-15T00:00:00+01:00",
  loadingSince: "2026-11-17T00:00:00+01:00",

  // Where the "Advertise" links send people.
  adEmail: "geraldsmediahouse@gmail.com",

  // A PAYING SPONSOR for the top strip and the card in the feed.
  // Leave name "" and myRock fills both spots with its own cards (follow us, send us your event).
  // When someone pays: fill in all four. logo = an image in images/, e.g. "images/sponsor.jpg".
  sponsor: { name: "", line: "", link: "", logo: "" },

  // Social pages. Leave empty ("") to hide a button.
  socials: {
    facebook: "https://www.facebook.com/1433439816521144",
    instagram: "https://www.instagram.com/myrockmalta/"
  },

  // Staying in (films, PS5 game, football). false = hidden, code kept. Set to true to bring it back.
  stayin: false,

  // Knock (the food billboard). false = hidden everywhere, code kept for later. Set to true to bring it back.
  knock: false,

  // Where "Get on Knock" sends restaurants. Empty = uses adEmail, or shows "opens soon".
  knockEmail: "geraldsmediahouse@gmail.com",

  // Weather location (Valletta).
  weather: { lat: 35.8989, lon: 14.5146, place: "Malta" },

  // How many events before the "This week" row starts sliding on its own.
  autoSlideFrom: 4
};
