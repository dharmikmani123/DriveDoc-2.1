import { OpenLocationCode } from 'open-location-code'
const select = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!
const strings: Record<string, string[]> = {
  title: ['Roadside help', 'சாலையோர உதவி'],
  intro: [
    'For a stopped driver or passenger in India. Tap a number to open your phone dialler. A connection depends on phone service.',
    'இந்தியாவில் வாகனத்தை நிறுத்திய ஓட்டுநர் அல்லது பயணிக்காக. எண்ணைத் தொட்டால் அழைப்புத் திரை திறக்கும். தொலைபேசி சேவை தேவை.',
  ],
  urgent: [
    'Immediate danger · Medical, fire or police emergency',
    'உடனடி ஆபத்து · மருத்துவம், தீயணைப்பு அல்லது காவல்துறை',
  ],
  highway: [
    'Roadside assistance on National Highways under NHAI',
    'NHAI தேசிய நெடுஞ்சாலைகளில் வாகன உதவி',
  ],
  note: [
    'DriveDoc is independent. Opening the dialler does not confirm assistance.',
    'DriveDoc தனிச் சேவை. அழைப்புத் திரை திறப்பது உதவியை உறுதி செய்யாது.',
  ],
  location: ['Describe your location', 'இருப்பிட விவரங்கள்'],
  local: [
    'Your card stays on this page until you copy or share it. Closing the page clears it.',
    'நகலெடுக்கும் அல்லது பகிரும் வரை விவரங்கள் இங்கேயே இருக்கும். பக்கத்தை மூடினால் அழியும்.',
  ],
  gps: ['Use my location', 'என் இருப்பிடத்தைப் பயன்படுத்து'],
  clear: ['Clear GPS', 'GPS அழி'],
  preview: ['Location card', 'இருப்பிட அட்டை'],
  unsent: ['Unsent · No request has been sent', 'அனுப்பப்படவில்லை · கோரிக்கை எதுவும் அனுப்பப்படவில்லை'],
  copy: ['Copy card', 'நகலெடு'],
  share: ['Share card', 'பகிர்'],
  review: ['', 'தமிழ் மொழிபெயர்ப்பு மனிதச் சரிபார்ப்பிற்காக காத்திருக்கிறது.'],
  landmark: ['Landmark', 'அருகிலுள்ள அடையாளம்'],
  road: ['Road or km marker', 'சாலை அல்லது கி.மீ. கல்'],
  direction: ['Travelling toward', 'செல்லும் ஊர்'],
  side: ['Carriageway or service road', 'சாலையின் பக்கம் அல்லது சேவைச் சாலை'],
  vehicle: ['Vehicle description', 'வாகன விவரம்'],
  lat: ['Latitude', 'அட்சரேகை'],
  lng: ['Longitude', 'தீர்க்கரேகை'],
  denied: ['GPS unavailable. Enter a landmark below.', 'GPS கிடைக்கவில்லை. அடையாளத்தை உள்ளிடவும்.'],
  copied: ['Copied', 'நகலெடுக்கப்பட்டது'],
  manual: ['Select the text to copy or share.', 'நகலெடுக்க உரையைத் தேர்வு செய்யவும்.'],
  accuracy: ['Reported accuracy', 'துல்லியம்'],
  edited: ['Manually entered', 'கைமுறைப் பதிவு'],
  invalid: ['Check both coordinates', 'இரு ஆயங்களையும் சரிபார்க்கவும்'],
}
import { readLanguage, activate, locale, type Lang } from './language'
const te: Record<string, string> = {
  title: 'రోడ్డు పక్కన సహాయం',
  intro: 'భారతదేశంలో వాహనం ఆపిన డ్రైవర్ లేదా ప్రయాణికుల కోసం. నంబర్ నొక్కితే డయలర్ తెరుచుకుంటుంది. కాల్ చేయడానికి ఫోన్ సిగ్నల్ అవసరం.',
  urgent: 'తక్షణ ప్రమాదం · వైద్య, అగ్నిమాపక లేదా పోలీసు అత్యవసర సేవలు',
  highway: 'NHAI జాతీయ రహదారులపై వాహన సహాయం',
  note: 'DriveDoc స్వతంత్ర సేవ. డయలర్ తెరిచినంత మాత్రాన సహాయం ఖరారు కాదు.',
  location: 'మీ స్థలాన్ని వివరించండి',
  local: 'కాపీ చేసే లేదా పంచుకునే వరకు కార్డు ఈ పేజీలోనే ఉంటుంది. పేజీ మూస్తే వివరాలు పోతాయి.',
  gps: 'నా స్థానాన్ని వాడండి',
  clear: 'GPS వివరాలు తొలగించండి',
  preview: 'స్థాన వివరాల కార్డు',
  unsent: 'పంపలేదు · ఏ అభ్యర్థనా పంపలేదు',
  copy: 'కాపీ చేయండి',
  share: 'పంచుకోండి',
  review: 'తెలుగు అనువాదానికి మానవ సమీక్ష అవసరం.',
  landmark: 'గుర్తించదగిన ప్రదేశం',
  road: 'రోడ్డు లేదా కిలోమీటరు రాయి',
  direction: 'వెళ్తున్న దిశ',
  side: 'రోడ్డు వైపు లేదా సర్వీసు రోడ్డు',
  vehicle: 'వాహన వివరాలు',
  lat: 'అక్షాంశం',
  lng: 'రేఖాంశం',
  denied: 'GPS అందుబాటులో లేదు. కింద దగ్గర్లోని గుర్తు రాయండి.',
  copied: 'కాపీ అయింది',
  manual: 'కాపీ చేయడానికి లేదా పంచుకోవడానికి వచనం ఎంచుకోండి.',
  accuracy: 'నమోదైన ఖచ్చితత్వం',
  edited: 'స్వయంగా నమోదు చేశారు',
  invalid: 'రెండు నిర్దేశాంకాలు తనిఖీ చేయండి',
}
let language = readLanguage()
const t = (key: string) => (language === 'te' ? te[key] : strings[key][language === 'ta' ? 1 : 0])
const keys = ['landmark', 'road', 'direction', 'side', 'vehicle', 'lat', 'lng']
const fields = keys.map((key) => {
  const label = document.createElement('label')
  const caption = document.createElement('span')
  caption.dataset.t = key
  const input = document.createElement('input')
  input.maxLength = 100
  input.autocomplete = 'off'
  input.oninput = () => {
    if (['lat', 'lng'].includes(key)) fix = undefined
    preview()
  }
  label.append(caption, input)
  select('#fields').append(label)
  return input
})
let fix: GeolocationPosition | undefined
const card = select<HTMLTextAreaElement>('textarea')
function preview() {
  const lines = fields
    .slice(0, 5)
    .flatMap((el, i) => (el.value.trim() ? [t(keys[i]) + ' · ' + el.value.trim()] : []))
  const [a, b] = fields.slice(5).map((f) => f.value.trim())
  if (a || b) {
    if (a && b && Math.abs(+a) <= 90 && Math.abs(+b) <= 180)
      lines.push(
        a + ', ' + b + ' · ' + new OpenLocationCode().encode(+a, +b, 10),
        fix
          ? t('accuracy') +
              ' ±' +
              Math.ceil(fix.coords.accuracy) +
              ' m · ' +
              new Date(fix.timestamp).toLocaleString(locale())
          : t('edited'),
      )
    else lines.push(t('invalid'))
  }
  card.value = lines.join('\n')
  for (const key of ['copy', 'share']) select<HTMLButtonElement>('#' + key).disabled = !card.value
  select('#result').textContent = ''
}
function render() {
  document.documentElement.lang = language
  document.title = t('title') + ' · DriveDoc'
  card.setAttribute('aria-label', t('preview'))
  document
    .querySelectorAll<HTMLElement>('[data-t]')
    .forEach((el) => (el.textContent = t(el.dataset.t!)))
  select<HTMLSelectElement>('#lang').value = language
  select('#lang').setAttribute('aria-label', { en: 'Language', ta: 'மொழி', te: 'భాష' }[language])
  select('#feedback').textContent = ''
  preview()
}
select('#lang').onchange = () => {
  language = select<HTMLSelectElement>('#lang').value as Lang
  activate(language)
  render()
}
select('#lang').hidden = select('article').hidden = false
select('#clear').onclick = () => {
  fix = undefined
  fields[5].value = fields[6].value = ''
  render()
}
select('#gps').onclick = () => {
  const denied = () => (select('#feedback').textContent = t('denied'))
  if (!navigator.geolocation) return denied()
  navigator.geolocation.getCurrentPosition(
    (p) => {
      fix = p
      fields[5].value = p.coords.latitude.toFixed(6)
      fields[6].value = p.coords.longitude.toFixed(6)
      render()
    },
    denied,
    { timeout: 10000, enableHighAccuracy: true },
  )
}
select('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(card.value)
    select('#result').textContent = t('copied')
  } catch {
    card.select()
    select('#result').textContent = t('manual')
  }
}
select('#share').onclick = async () => {
  try {
    await navigator.share({ text: card.value })
  } catch {
    card.select()
    select('#result').textContent = t('manual')
  }
}
render()
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
