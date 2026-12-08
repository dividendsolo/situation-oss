import { ownWords, type QuotedLine } from "./quote";

const TAKE =
  /\b(?:is|are|was|were)\s+(?:officially\s+|already\s+|long\s+)?over\b(?=\s*(?:[.,!?;:…—–"»)\]]|$))|\bstill\s+los(?:t|e|es|ing)\b|\b(?:the\s+)?jokes?\s+write\s+themselves\b|\b(?:is|are)\s+(?:finished|dead|toast)\b(?=\s*(?:[.,!?;:…—–"»)\]]|$))|\bshould have listened\b|\bcop(?:e|es|ing)\b|\bdelusion\w*\b|\bseeth\w*\b|\bbutthurt\b|\bclowns?\b|\bclown ?show\b|\bcircus\b|\bmoron\w*\b|\bidiot\w*\b|\bstupid\b|\bdumb\b|\bpathetic\b|\bembarrass\w*\b|\bhumiliat\w*\b|\bdisgrace\w*\b|\bshameful\b|\blosers?\b|\bnever learn\w*\b|\blaughing ?stock\b|\bhegemon\w*\b/i;

const REPORT_VERB =
  /\bsaid\b|\bsays\b|\bsay\b|\bsaying\b|\btold\b|\btells?\b|\breport\w*\b|\baccording to\b|\bannounc\w*\b|\bconfirm\w*\b|\bdeclar\w*\b|\bdeni\w*\b|\bdenies\b|\bclaim\w*\b|\bwarn\w*\b|\baccus\w*\b|\burg\w*\b|\bcall(?:ed|s)?\b|\bstatement\b|\breact\w*\b|\brespond\w*\b|\bnegoti\w*\b|\bcomment\w*\b|\bthreaten\w*\b|\bargu\w*\b|\bblam\w*\b|\bnominat\w*\b|\brepeat\w*\b|\balleg\w*\b|\bpledg\w*\b|\bpromis\w*\b|\bask\w*\b/i;

const NEWS_VERB =
  /\bstruck\b|\bstrikes?\b|\battacked\b|\battacking\b|\bhit\b|\bkilled\b|\bkills?\b|\bdead\b|\bwound\w*\b|\binjur\w*\b|\bdamag\w*\b|\bdestroy\w*\b|\bexplo\w*\b|\bdetonat\w*\b|\bcrash\w*\b|\bfire\b|\bfired\b|\blaunch\w*\b|\bintercept\w*\b|\bdowned\b|\bshot down\b|\bbomb\w*\b|\bshell\w*\b|\bblast\w*\b|\bseiz\w*\b|\bdetain\w*\b|\barrest\w*\b|\bevacuat\w*\b|\brescu\w*\b|\bdeploy\w*\b|\bsuppl\w*\b|\bdeliver\w*\b|\bexport\w*\b|\bimport\w*\b|\bshipment\w*\b|\bships?\b|\bvessel\w*\b|\bsign\w*\b|\bagree\w*\b|\bmeet\w*\b|\bmet\b|\btalks?\b|\bdiscuss\w*\b|\bapprov\w*\b|\breject\w*\b|\border\w*\b|\bimpos\w*\b|\blift\w*\b|\bban\w*\b|\bblock\w*\b|\bhalt\w*\b|\bsuspend\w*\b|\bresum\w*\b|\bclos\w*\b|\bopened\b|\bopens\b|\bcancel\w*\b|\bdelay\w*\b|\bdivert\w*\b|\blanded\b|\btook off\b|\bsanction\w*\b|\btariff\w*\b|\bdeals?\b|\btreaty\b|\bceasefire\b|\belect\w*\b|\bvote\w*\b|\bresign\w*\b|\bindict\w*\b|\bconvict\w*\b|\bfined\b|\bruled\b|\bdecid\w*\b|\bvisit\w*\b|\barriv\w*\b|\bdepart\w*\b|\breturn\w*\b|\bflew\b|\bflying\b|\bfly\b|\bmov\w*\b|\btroops?\b|\badvanc\w*\b|\bretreat\w*\b|\bwithdraw\w*\b|\bdied\b|\bdie[sd]?\b|\bpose[sd]?\b|\bphoto\w*\b|\bvideo\w*\b|\bfootage\b|\bheld\b|\bhost\w*\b|\bdonat\w*\b|\btrain\w*\b|\bdeal\b|\bsent off\b|\bmade\b|\bexpel\w*\b|\bdefeat\w*\b|\binvestigat\w*\b|\bfund\w*\b|\bcontribut\w*\b|\brepel\w*\b/i;

const NAMED_SPEAKER = /(?<![\w@])[\w'’.-]+(?:\s+[\w'’.-]+){0,5}:\s/;

const EVENT = new RegExp(
  `${REPORT_VERB.source}|${NEWS_VERB.source}|${NAMED_SPEAKER.source}`,
  "i",
);

export function isOpinion(line: QuotedLine) {
  const words = ownWords(line);
  return TAKE.test(words) && !EVENT.test(words);
}
