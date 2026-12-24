// JSONL object filter (Node 22, standard library only).
// Reads the only file /input/<id>.in, writes passing lines byte-unchanged
// (each followed by one LF) to /output/<id>.out. A line passes iff it parses
// per RFC 8259 as a single JSON value whose top level is an object.
// MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR override the directories (local tests).

import fs from "node:fs";
import path from "node:path";

const LF = 0x0a;

// Iterative RFC 8259 validator: true iff `s` is exactly one JSON object
// (surrounding JSON whitespace allowed). Only used as a fallback if
// JSON.parse ever throws RangeError on deeply nested input; JSON.parse is
// the authoritative check on every other path.
function isJsonObjectIterative(s) {
  const n = s.length;
  let i = 0;
  const stack = []; // "{" or "["
  let expect = "value"; // "value" | "key" | "afterValue"

  const skipWs = () => {
    while (i < n) {
      const c = s.charCodeAt(i);
      if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) i++;
      else break;
    }
  };

  const parseString = () => {
    // s[i] === '"'
    i++;
    while (i < n) {
      const c = s.charCodeAt(i);
      if (c === 0x22) { i++; return true; } // closing quote
      if (c < 0x20) return false; // raw control character
      if (c === 0x5c) { // backslash escape
        i++;
        if (i >= n) return false;
        const e = s[i];
        if (e === '"' || e === "\\" || e === "/" || e === "b" ||
            e === "f" || e === "n" || e === "r" || e === "t") {
          i++;
        } else if (e === "u") {
          for (let k = 1; k <= 4; k++) {
            const h = s.charCodeAt(i + k);
            const hex = (h >= 0x30 && h <= 0x39) ||
                        (h >= 0x41 && h <= 0x46) ||
                        (h >= 0x61 && h <= 0x66);
            if (!hex) return false;
          }
          i += 5;
        } else {
          return false;
        }
      } else {
        i++;
      }
    }
    return false; // unterminated
  };

  const parseNumber = () => {
    if (s[i] === "-") i++;
    if (s[i] === "0") {
      i++;
    } else if (s[i] >= "1" && s[i] <= "9") {
      while (s[i] >= "0" && s[i] <= "9") i++;
    } else {
      return false;
    }
    if (s[i] === ".") {
      i++;
      if (!(s[i] >= "0" && s[i] <= "9")) return false;
      while (s[i] >= "0" && s[i] <= "9") i++;
    }
    if (s[i] === "e" || s[i] === "E") {
      i++;
      if (s[i] === "+" || s[i] === "-") i++;
      if (!(s[i] >= "0" && s[i] <= "9")) return false;
      while (s[i] >= "0" && s[i] <= "9") i++;
    }
    return true;
  };

  skipWs();
  if (s[i] !== "{") return false; // top level must be an object

  for (;;) {
    if (expect === "value") {
      skipWs();
      const c = s[i];
      if (c === "{") {
        i++;
        stack.push("{");
        skipWs();
        if (s[i] === "}") { i++; stack.pop(); expect = "afterValue"; }
        else expect = "key";
      } else if (c === "[") {
        i++;
        stack.push("[");
        skipWs();
        if (s[i] === "]") { i++; stack.pop(); expect = "afterValue"; }
        else expect = "value";
      } else if (c === '"') {
        if (!parseString()) return false;
        expect = "afterValue";
      } else if (c === "t") {
        if (!s.startsWith("true", i)) return false;
        i += 4; expect = "afterValue";
      } else if (c === "f") {
        if (!s.startsWith("false", i)) return false;
        i += 5; expect = "afterValue";
      } else if (c === "n") {
        if (!s.startsWith("null", i)) return false;
        i += 4; expect = "afterValue";
      } else if (c === "-" || (c >= "0" && c <= "9")) {
        if (!parseNumber()) return false;
        expect = "afterValue";
      } else {
        return false;
      }
    } else if (expect === "key") {
      skipWs();
      if (s[i] !== '"') return false;
      if (!parseString()) return false;
      skipWs();
      if (s[i] !== ":") return false;
      i++;
      expect = "value";
    } else { // afterValue
      if (stack.length === 0) {
        skipWs();
        return i === n;
      }
      skipWs();
      const top = stack[stack.length - 1];
      if (s[i] === ",") {
        i++;
        expect = top === "{" ? "key" : "value";
      } else if ((top === "{" && s[i] === "}") ||
                 (top === "[" && s[i] === "]")) {
        i++;
        stack.pop();
        expect = "afterValue";
      } else {
        return false;
      }
    }
  }
}

function linePasses(line) {
  // Fast reject: first non-JSON-whitespace byte must be '{'.
  // (LF cannot occur inside a line; CR/space/tab are the possible ws bytes.)
  let j = 0;
  while (j < line.length) {
    const b = line[j];
    if (b === 0x20 || b === 0x09 || b === 0x0d) j++;
    else break;
  }
  if (j >= line.length || line[j] !== 0x7b) return false;

  // Symmetric fast reject: the last non-whitespace byte must be '}'.
  // An object text ends with '}' plus optional JSON whitespace, so a line
  // failing this (broken at the end, trailing junk) cannot pass; rejecting
  // here avoids decoding and parsing up to 1,000,000 bytes just to fail.
  let k = line.length - 1;
  while (k > j) {
    const b = line[k];
    if (b === 0x20 || b === 0x09 || b === 0x0d) k--;
    else break;
  }
  if (line[k] !== 0x7d) return false;

  const text = line.toString("utf8");
  try {
    const v = JSON.parse(text);
    return typeof v === "object" && v !== null && !Array.isArray(v);
  } catch (err) {
    if (err instanceof RangeError) return isJsonObjectIterative(text);
    return false;
  }
}

function processFile(inputPath, outputPath) {
  const data = fs.readFileSync(inputPath);
  const chunks = [];
  const lf = Buffer.from([LF]);
  let start = 0;
  while (start < data.length) {
    let end = data.indexOf(LF, start);
    if (end === -1) end = data.length;
    const line = data.subarray(start, end);
    if (linePasses(line)) {
      chunks.push(line, lf);
    }
    start = end + 1;
  }
  // Empty input -> no lines -> empty output, still written.
  fs.writeFileSync(outputPath, Buffer.concat(chunks));
}

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

fs.mkdirSync(outputDir, { recursive: true });
for (const name of fs.readdirSync(inputDir).sort()) {
  if (!name.endsWith(".in")) continue;
  const id = name.slice(0, -3);
  processFile(path.join(inputDir, name), path.join(outputDir, id + ".out"));
}
