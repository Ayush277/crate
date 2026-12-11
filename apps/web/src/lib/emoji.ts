/**
 * A hand-picked emoji set for the sheet and document editors, grouped like the system pickers.
 * Each entry is "emoji name words"; the words are what search matches. The full Unicode set is
 * always available from the system picker (Ctrl+Cmd+Space on a Mac, Win+. on Windows).
 */
const RAW: Record<string, string> = {
  Status: `✅ check done yes tick|☑️ checkbox ballot|✔️ check mark|❌ cross no wrong|❎ cross button|⚠️ warning caution|❗ exclamation important|❓ question|❕ white exclamation|⭐ star|🌟 glowing star|💯 hundred perfect|🔥 fire hot|🆕 new|🆗 ok|🆙 up|🔴 red circle|🟠 orange circle|🟡 yellow circle|🟢 green circle|🔵 blue circle|🟣 purple circle|🟤 brown circle|⚫ black circle|⚪ white circle|🟥 red square|🟧 orange square|🟨 yellow square|🟩 green square|🟦 blue square|🟪 purple square|⬛ black square|⬜ white square|🔺 red triangle up|🔻 red triangle down|➕ plus|➖ minus|✖️ multiply|➗ divide|♾️ infinity|⏳ hourglass pending|⌛ hourglass done|🚫 prohibited blocked|⛔ no entry|🔒 locked|🔓 unlocked|🔑 key|🏁 finish flag|🚩 red flag|`,
  Arrows: `⬆️ up arrow|⬇️ down arrow|➡️ right arrow|⬅️ left arrow|↗️ up right arrow|↘️ down right arrow|↙️ down left arrow|↖️ up left arrow|↕️ up down arrow|↔️ left right arrow|🔼 up button|🔽 down button|⏩ fast forward|⏪ rewind|🔁 repeat|🔄 refresh sync|↩️ return back|↪️ forward|🔝 top|🔙 back|`,
  Smileys: `😀 grinning happy|😃 smile big|😄 smile eyes|😁 beaming grin|😆 laughing|😅 sweat smile|😂 joy tears laugh|🤣 rofl rolling|🙂 slight smile|🙃 upside down|😉 wink|😊 blush smile|😇 halo innocent|🥰 love hearts|😍 heart eyes|🤩 star struck|😘 kiss|😋 yum tasty|😛 tongue|😜 wink tongue|🤪 zany crazy|🤑 money mouth|🤗 hug|🤭 hand over mouth|🤫 shush quiet|🤔 thinking|🤐 zipper mouth|😐 neutral|😑 expressionless|😶 no mouth|😏 smirk|😒 unamused|🙄 eye roll|😬 grimace|😌 relieved|😔 pensive|😪 sleepy|😴 sleeping|😷 mask sick|🤒 thermometer ill|🤕 bandage hurt|🤢 nauseated|🤧 sneeze|🥵 hot|🥶 cold|😵 dizzy|🤯 mind blown|🤠 cowboy|🥳 party|😎 cool sunglasses|🤓 nerd|🧐 monocle|😕 confused|😟 worried|🙁 frown|😮 open mouth|😲 astonished|😳 flushed|🥺 pleading|😢 cry|😭 sob|😱 scream|😖 confounded|😣 persevere|😞 disappointed|😓 downcast sweat|😩 weary|😫 tired|🥱 yawn|😤 triumph huff|😡 angry pout|😠 angry|🤬 swearing|😈 devil smile|💀 skull|💩 poop|🤡 clown|👻 ghost|👽 alien|🤖 robot|`,
  People: `👍 thumbs up like yes|👎 thumbs down no|👌 ok hand|✌️ victory peace|🤞 fingers crossed luck|🤝 handshake deal|👏 clap applause|🙌 raised hands celebrate|👐 open hands|🙏 pray thanks please|✍️ writing|💪 muscle strong|👋 wave hello|🤚 raised back hand|✋ raised hand stop|👆 point up|👇 point down|👉 point right|👈 point left|☝️ index up|🫶 heart hands|👀 eyes look|🧠 brain|👤 person silhouette|👥 people group team|🧑‍💻 technologist developer|🧑‍💼 office worker|🧑‍🏫 teacher|🧑‍🎓 student|🧑‍🍳 cook|🧑‍🔧 mechanic|🧑‍⚕️ health worker|🧑‍🎨 artist|🏃 running|🚶 walking|💃 dancing|🙋 raising hand|🤷 shrug|🤦 facepalm|🙅 no gesture|🙆 ok gesture|👶 baby|👨‍👩‍👧 family|`,
  Hearts: `❤️ red heart love|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🖤 black heart|🤍 white heart|🤎 brown heart|💔 broken heart|❣️ heart exclamation|💕 two hearts|💖 sparkling heart|💗 growing heart|💘 cupid arrow|💝 heart ribbon gift|💯 hundred|💢 anger|💥 boom collision|💫 dizzy star|💦 sweat drops|💨 dash|💬 speech bubble comment|💭 thought bubble|💤 zzz sleep|✨ sparkles|🎉 party popper celebrate|🎊 confetti|`,
  Work: `📈 chart up increase growth|📉 chart down decrease|📊 bar chart stats|💰 money bag|💵 dollar banknote|💶 euro banknote|💷 pound banknote|💴 yen banknote|🪙 coin|💳 credit card payment|🧾 receipt invoice|💹 chart yen|🏦 bank|📅 calendar date|📆 tear off calendar|🗓️ spiral calendar|⏰ alarm clock|⏱️ stopwatch|🕒 clock three|📌 pushpin pin|📍 round pin location|📎 paperclip attachment|🖇️ linked paperclips|✏️ pencil edit|🖊️ pen|📝 memo note|📋 clipboard|📁 folder|📂 open folder|🗂️ card index dividers|🗃️ card file box|📦 package box|📮 postbox|📧 email|✉️ envelope|📨 incoming envelope|📞 telephone phone|📱 mobile phone|💻 laptop computer|🖥️ desktop computer|⌨️ keyboard|🖨️ printer|🖱️ mouse|💾 floppy save|💿 disc|🔍 magnifier search|🔎 magnifier right|💡 light bulb idea|🔦 flashlight|🔧 wrench tool|🔨 hammer|🛠️ tools|⚙️ gear settings|🧰 toolbox|🔗 link|🧲 magnet|🧪 test tube experiment|🔬 microscope|🗑️ wastebasket delete trash|🏷️ label tag|🔖 bookmark|📚 books|📖 open book|📰 newspaper|📣 megaphone announce|📢 loudspeaker|🔔 bell notification|🔕 bell off|🎯 target goal|🏆 trophy win|🥇 gold medal first|🥈 silver medal second|🥉 bronze medal third|🎖️ medal|🚀 rocket launch|🛒 shopping cart|🎁 gift present|`,
  Food: `☕ coffee hot drink|🍵 tea|🧃 juice|🥤 cup straw|🍺 beer|🍷 wine|🥂 cheers|🍾 champagne|🍎 red apple|🍊 orange|🍋 lemon|🍌 banana|🍉 watermelon|🍇 grapes|🍓 strawberry|🥭 mango|🍍 pineapple|🥥 coconut|🥑 avocado|🍅 tomato|🥕 carrot|🌽 corn|🌶️ hot pepper chilli|🥦 broccoli|🧄 garlic|🧅 onion|🥔 potato|🍞 bread|🥐 croissant|🧀 cheese|🥚 egg|🍳 cooking|🥞 pancakes|🍔 burger|🍟 fries|🍕 pizza|🌭 hot dog|🌮 taco|🌯 burrito|🥗 salad|🍝 spaghetti|🍜 noodles ramen|🍛 curry rice|🍚 rice|🍣 sushi|🍱 bento|🥟 dumpling|🍩 doughnut|🍪 cookie|🎂 birthday cake|🍰 cake slice|🧁 cupcake|🍫 chocolate|🍬 candy|🍭 lollipop|🍦 ice cream|`,
  Nature: `🌞 sun face|☀️ sunny|⛅ partly cloudy|☁️ cloud|🌧️ rain|⛈️ storm|❄️ snowflake|🌈 rainbow|⚡ lightning|💧 droplet water|🌊 wave|🌍 earth globe|🌙 moon|🌱 seedling grow|🌿 herb|🍀 four leaf clover luck|🌵 cactus|🌲 tree evergreen|🌳 tree|🌴 palm tree|🌸 cherry blossom|🌹 rose|🌻 sunflower|🌼 blossom|🍁 maple leaf|🍂 fallen leaves|🐶 dog|🐱 cat|🐭 mouse|🐰 rabbit|🦊 fox|🐻 bear|🐼 panda|🐨 koala|🐯 tiger|🦁 lion|🐮 cow|🐷 pig|🐸 frog|🐵 monkey|🐔 chicken|🐧 penguin|🐦 bird|🦆 duck|🦉 owl|🐝 bee|🦋 butterfly|🐢 turtle|🐍 snake|🐙 octopus|🐟 fish|🐬 dolphin|🐳 whale|🐘 elephant|🦒 giraffe|🐎 horse|`,
  Travel: `🏠 house home|🏢 office building|🏫 school|🏥 hospital|🏪 store shop|🏭 factory|🏗️ construction|🏖️ beach|🏔️ mountain|🗺️ map|🧭 compass|🚗 car|🚕 taxi|🚌 bus|🚚 truck delivery|🚛 lorry|🚲 bicycle|🛵 scooter|🏍️ motorcycle|🚆 train|🚇 metro|✈️ airplane flight|🛫 departure|🛬 arrival|🚢 ship|⛽ fuel|🚦 traffic light|🚧 construction barrier|⚓ anchor|🎡 ferris wheel|⛺ tent camping|🏕️ camping|🧳 luggage|🎫 ticket|`,
  Activities: `⚽ football soccer|🏀 basketball|🏏 cricket|🏈 american football|⚾ baseball|🎾 tennis|🏐 volleyball|🏓 ping pong|🏸 badminton|🏊 swimming|🚴 cycling|🧘 yoga|🏋️ weights gym|🎮 video game|🎲 dice game|♟️ chess|🧩 puzzle|🎨 art palette|🎬 film clapper|🎤 microphone|🎧 headphones|🎵 music note|🎸 guitar|🎹 piano|📷 camera|📸 camera flash|🎥 movie camera|📺 television|🎈 balloon|🎀 ribbon|🪔 diya lamp|🎆 fireworks|🎃 pumpkin|🎄 christmas tree|`,
  Flags: `🇮🇳 india flag|🇺🇸 united states flag usa|🇬🇧 united kingdom flag uk|🇪🇺 european union flag|🇨🇦 canada flag|🇦🇺 australia flag|🇩🇪 germany flag|🇫🇷 france flag|🇪🇸 spain flag|🇮🇹 italy flag|🇯🇵 japan flag|🇨🇳 china flag|🇰🇷 korea flag|🇧🇷 brazil flag|🇲🇽 mexico flag|🇦🇪 uae flag|🇸🇬 singapore flag|🇳🇱 netherlands flag|🇸🇪 sweden flag|🇿🇦 south africa flag|🏳️ white flag|🏴 black flag|🏳️‍🌈 rainbow flag|`,
};

export interface Emoji {
  e: string;
  name: string;
}

export const EMOJI_GROUPS: { label: string; items: Emoji[] }[] = Object.entries(RAW).map(([label, list]) => ({
  label,
  items: list
    .split("|")
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const i = x.indexOf(" ");
      return { e: x.slice(0, i), name: x.slice(i + 1) };
    }),
}));

export function searchEmoji(q: string): Emoji[] {
  const t = q.trim().toLowerCase();
  if (!t) return [];
  const seen = new Set<string>();
  const out: Emoji[] = [];
  for (const g of EMOJI_GROUPS)
    for (const it of g.items)
      if (!seen.has(it.e) && it.name.split(" ").some((w) => w.startsWith(t) || (t.length > 2 && it.name.includes(t)))) {
        seen.add(it.e);
        out.push(it);
      }
  return out;
}

const RECENT_KEY = "crate:recent-emoji";
export function recentEmoji(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 24) : [];
  } catch {
    return [];
  }
}
export function rememberEmoji(e: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...recentEmoji().filter((x) => x !== e)].slice(0, 24)));
  } catch {
    /* private mode */
  }
}
