/**
 * Opening the website's address on a device where someone has signed in to Crate goes straight to the
 * workspace, behind a short splash, instead of showing the website. Anyone who hasn't signed in here
 * still gets the website, introduced the first time by a short intro and a sign-up card
 * (FirstVisit). `/?site` (or any link to the website from inside Crate) always shows it plainly.
 * Runs before first paint, so the website never flashes.
 */
export const DIRECT_KEY = "crate.openDirect";
/** Set once someone has seen the first-visit intro (src/components/marketing/first-visit.tsx). */
export const INTRO_SEEN_KEY = "crate.introSeen";
const SPLASH_KEY = "crate.splash";

export const directBootScript = `(function(){try{var d=document.documentElement;var l=location;
if(sessionStorage.getItem(${JSON.stringify(SPLASH_KEY)})==="1"&&l.pathname.indexOf("/app/")===0){sessionStorage.removeItem(${JSON.stringify(SPLASH_KEY)});d.setAttribute("data-splash","");setTimeout(function(){d.removeAttribute("data-splash")},2600);return}
if(l.pathname!=="/")return;if(/[?&]site(=|&|$)/.test(l.search))return;
if(localStorage.getItem(${JSON.stringify(DIRECT_KEY)})!=="1"){if(localStorage.getItem(${JSON.stringify(INTRO_SEEN_KEY)})!=="1"&&!/bot|crawl|spider|slurp|lighthouse|headless|preview|facebookexternalhit|whatsapp|embed|python|curl/i.test(navigator.userAgent)&&!(document.referrer&&new URL(document.referrer).origin===l.origin)){d.setAttribute("data-intro","");setTimeout(function(){d.removeAttribute("data-intro")},4000)}return}
if(document.referrer){try{if(new URL(document.referrer).origin===l.origin)return}catch(e){}}
sessionStorage.setItem(${JSON.stringify(SPLASH_KEY)},"1");d.setAttribute("data-boot","app");l.replace("/app/")}catch(e){}})();`;

export function rememberSignedIn(on: boolean) {
  try {
    if (on) window.localStorage.setItem(DIRECT_KEY, "1");
    else window.localStorage.removeItem(DIRECT_KEY);
  } catch {
    // Storage blocked: the website shows as usual.
  }
}
