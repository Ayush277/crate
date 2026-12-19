/**
 * Opening the website's address on a device where someone has signed in to Crate goes straight to the
 * workspace, behind a short splash, instead of showing the website. Anyone who hasn't signed in here
 * still gets the website, behind the same loading screen (FirstVisit). `/?site` (or any link to the
 * website from inside Crate) always shows it plainly.
 * Crate installed as an app (the Mac app, or from Chrome or Edge) plays the same splash each time its window opens.
 * Runs before first paint, so the website never flashes. It also keeps Chrome's install offer for the
 * website's Install button (InstallApp).
 */
export const DIRECT_KEY = "crate.openDirect";
const SPLASH_KEY = "crate.splash";
/** Set once per installed-app window, so the splash plays when the window opens, not on every reload. */
const WINDOW_KEY = "crate.appWindow";

export const directBootScript = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__crateInstall=e;dispatchEvent(new Event("crate:installable"))});
(function(){try{var d=document.documentElement;var l=location;var inApp=l.pathname.indexOf("/app/")===0;
var win=inApp&&("__TAURI_INTERNALS__" in window||window.matchMedia&&matchMedia("(display-mode: standalone)").matches)&&!sessionStorage.getItem(${JSON.stringify(WINDOW_KEY)});
if(win)sessionStorage.setItem(${JSON.stringify(WINDOW_KEY)},"1");
if(inApp&&(win||sessionStorage.getItem(${JSON.stringify(SPLASH_KEY)})==="1")){sessionStorage.removeItem(${JSON.stringify(SPLASH_KEY)});d.setAttribute("data-splash","");setTimeout(function(){d.removeAttribute("data-splash")},2600);return}
if(l.pathname!=="/")return;if(/[?&]site(=|&|$)/.test(l.search))return;
if(localStorage.getItem(${JSON.stringify(DIRECT_KEY)})!=="1"){if(!/bot|crawl|spider|slurp|lighthouse|headless|preview|facebookexternalhit|whatsapp|embed|python|curl/i.test(navigator.userAgent)&&!(document.referrer&&new URL(document.referrer).origin===l.origin)){d.setAttribute("data-intro","");setTimeout(function(){d.removeAttribute("data-intro")},4000)}return}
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
