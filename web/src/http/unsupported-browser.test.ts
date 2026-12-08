import { describe, expect, it } from "vitest";
import { parseUserAgent, unsupportedBrowser } from "./unsupported-browser";

const CHROME_118 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118 Safari/537.36";
const CHROME_120 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";
const SAFARI_17_2 =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2.0 Safari/605.1.15";
const SAFARI_17_1 =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15";
const FIREFOX_114 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/114.0";
const FIREFOX_121 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0";
const IE_11 =
  "Mozilla/5.0 (Windows NT 10.0; WOW64; Trident/7.0; rv:11.0) like Gecko";
const IE_6 = "Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1)";
const OPERA_106 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 OPR/106.0.0.0";
const GOOGLEBOT =
  "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/W.X.Y.Z Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const EDGE_120 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0";

describe("the browser gate", () => {
  it("follows Rails' modern set: Safari 17.2+, Chrome 120+, Firefox 121+, Opera 106+", () => {
    expect(unsupportedBrowser(CHROME_118)).toBe(true);
    expect(unsupportedBrowser(CHROME_120)).toBe(false);
    expect(unsupportedBrowser(SAFARI_17_1)).toBe(true);
    expect(unsupportedBrowser(SAFARI_17_2)).toBe(false);
    expect(unsupportedBrowser(FIREFOX_114)).toBe(true);
    expect(unsupportedBrowser(FIREFOX_121)).toBe(false);
    expect(unsupportedBrowser(OPERA_106)).toBe(false);
  });

  it("refuses Internet Explorer at any version", () => {
    expect(unsupportedBrowser(IE_11)).toBe(true);
    expect(unsupportedBrowser(IE_6)).toBe(true);
  });

  it("lets browsers Rails does not guard through", () => {
    expect(unsupportedBrowser(EDGE_120)).toBe(false);
    expect(unsupportedBrowser("")).toBe(false);
    expect(unsupportedBrowser(null)).toBe(false);
    expect(unsupportedBrowser("curl/8.5.0")).toBe(false);
  });

  it("lets bots through", () => {
    expect(unsupportedBrowser(GOOGLEBOT)).toBe(false);
  });

  it("names the browser it read", () => {
    expect(parseUserAgent(CHROME_120)).toMatchObject({
      name: "Chrome",
      version: "120",
    });
    expect(parseUserAgent(SAFARI_17_2)).toMatchObject({
      name: "Safari",
      version: "17.2.0",
    });
    expect(parseUserAgent(IE_6)).toMatchObject({
      name: "Internet Explorer",
      version: "6.0",
    });
  });
});
