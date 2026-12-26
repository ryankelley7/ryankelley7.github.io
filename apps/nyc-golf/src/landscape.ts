// The drawing at the top of the page: a green with a flag, and the New York skyline behind it. Its
// colours are the variables in colors.css, so it is a day scene in the light theme and a night
// scene in the dark one, where the stars and the lit windows show.
//
// styles.css sets its height and centres it at that scale, whatever the window's width. The hills
// and the stars run on past both ends of the viewBox to fill a wide window.

export const LANDSCAPE = `<svg class="landscape" viewBox="0 30 1280 270" aria-hidden="true" focusable="false">
  <path fill="var(--star)" d="M-560 42h2v2h-2zM-363 95h2v2h-2zM-166 74h2v2h-2zM31 53h2v2h-2zM228 106h2v2h-2zM425 85h2v2h-2zM622 64h2v2h-2zM819 43h2v2h-2zM1016 96h2v2h-2zM1213 75h2v2h-2zM1410 54h2v2h-2zM1607 107h2v2h-2zM1804 86h2v2h-2zM-399 65h2v2h-2zM-202 44h2v2h-2zM-5 97h2v2h-2zM192 76h2v2h-2zM389 55h2v2h-2zM586 108h2v2h-2zM783 87h2v2h-2zM980 66h2v2h-2zM1177 45h2v2h-2zM1374 98h2v2h-2zM1571 77h2v2h-2zM1768 56h2v2h-2zM-435 109h2v2h-2zM-238 88h2v2h-2zM-41 67h2v2h-2zM156 46h2v2h-2zM353 99h2v2h-2zM550 78h2v2h-2zM747 57h2v2h-2zM944 110h2v2h-2zM1141 89h2v2h-2zM1338 68h2v2h-2zM1535 47h2v2h-2zM1732 100h2v2h-2zM-471 79h2v2h-2zM-274 58h2v2h-2zM-77 111h2v2h-2zM120 90h2v2h-2zM317 69h2v2h-2zM514 48h2v2h-2zM711 101h2v2h-2zM908 80h2v2h-2zM1105 59h2v2h-2zM1302 112h2v2h-2zM1499 91h2v2h-2zM1696 70h2v2h-2zM-507 49h2v2h-2zM-310 102h2v2h-2zM-113 81h2v2h-2zM84 60h2v2h-2zM281 113h2v2h-2zM478 92h2v2h-2zM675 71h2v2h-2zM872 50h2v2h-2zM1069 103h2v2h-2zM1266 82h2v2h-2zM1463 61h2v2h-2z"/>
  <circle fill="var(--sun)" cx="560" cy="96" r="26"/>
  <path fill="var(--city)" d="M600 226V172h26V226zM630 226V148h20V226zM654 226V164h30V226zM688 226V130h18V226zM710 226V156h34V226zM748 226V114h24V226zM776 226V142h16V226zM796 226V168h40V226zM840 226V136h22V226zM866 226V160h30V226zM900 226V122h18V226zM922 226V166h36V226zM962 226V180h24V226zM990 226V192h30V226zM757 116V84h6v32zM906 124l3-18 3 18z"/>
  <path fill="var(--star)" d="M605 182h3v4h-3zM635 158h3v4h-3zM659 174h3v4h-3zM715 166h3v4h-3zM753 124h3v4h-3zM801 178h3v4h-3zM845 146h3v4h-3zM871 170h3v4h-3zM927 176h3v4h-3zM967 190h3v4h-3zM995 202h3v4h-3zM610 189h3v4h-3zM640 165h3v4h-3zM664 181h3v4h-3zM720 173h3v4h-3zM758 131h3v4h-3zM806 185h3v4h-3zM850 153h3v4h-3zM876 177h3v4h-3zM932 183h3v4h-3zM972 197h3v4h-3zM1000 209h3v4h-3zM615 196h3v4h-3zM645 172h3v4h-3zM669 188h3v4h-3zM725 180h3v4h-3zM763 138h3v4h-3zM811 192h3v4h-3zM855 160h3v4h-3zM881 184h3v4h-3zM937 190h3v4h-3zM977 204h3v4h-3zM1005 216h3v4h-3z"/>
  <path fill="var(--hill-far)" d="M-1600 200C-1300 230-1060 170-800 196S-160 236 0 206C160 176 300 190 470 210S820 222 960 206 1180 176 1280 190 1700 236 1960 204 2500 170 2880 196V300H-1600Z"/>
  <path fill="var(--hill-mid)" d="M-1600 226C-1300 250-1000 200-760 222S-180 272 0 238C180 204 380 214 600 232S1020 236 1280 210 1800 190 2060 226 2560 250 2880 222V300H-1600Z"/>
  <path fill="var(--hill-near)" d="M150 224a13 13 0 0 1 24-8 15 15 0 0 1 28 0 12 12 0 0 1 20 6zM930 236a14 14 0 0 1 25-9 16 16 0 0 1 30-1 13 13 0 0 1 22 4zM1090 226a12 12 0 0 1 22-8 14 14 0 0 1 26 0 11 11 0 0 1 18 2z"/>
  <path fill="var(--fairway)" d="M560 300C640 276 780 274 800 258S700 240 730 231L770 232C750 242 900 246 880 266S760 284 740 300Z"/>
  <path fill="var(--fairway-mown)" d="M596 288C680 276 820 274 842 262L880 266C872 280 780 284 755 294ZM730 231L744 231C722 241 838 246 846 254L812 254C790 250 700 242 730 231Z"/>
  <path fill="var(--sand)" d="M812 243q20-9 44-3t30 9q-16 8-42 5t-32-11z"/>
  <path fill="var(--hill-near)" d="M-1600 250C-1300 230-1000 280-700 262S-150 288 0 262C150 236 330 238 520 262S900 300 1000 300H-1600Z"/>
  <path fill="var(--fairway)" d="M330 258q70-20 150-6t92 26q-60 18-150 8t-92-28z"/>
  <path fill="var(--fairway-mown)" d="M372 247q26-6 52-6l-22 45q-26-5-46-14zM470 241q26 4 48 9l-30 37q-24 2-44 1zM548 261q18 8 24 17-20 6-46 9z"/>
  <path fill="var(--sand)" d="M262 262q22-10 44-6t28 12q-20 9-44 6t-28-12z"/>
  <ellipse fill="var(--hill-near)" cx="470" cy="266" rx="7" ry="2.5"/>
  <path stroke="var(--flagpole)" stroke-width="2.5" d="M470 266V168"/>
  <path fill="var(--flag)" d="M470 168l44 14-44 15z"/>
  <circle fill="var(--ball)" cx="505" cy="271" r="3.5"/>
</svg>`;
