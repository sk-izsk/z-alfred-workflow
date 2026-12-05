// Read-only local spelling guesses. Does not learn words, inspect the clipboard or change system preferences.
function run(argv) {
  try {
    ObjC.import("AppKit");
    var word = String(argv[0] || "");
    if (!word || word.length > 100) return JSON.stringify({ words: [] });
    var guesses = $.NSSpellChecker.sharedSpellChecker.guessesForWordRangeInStringLanguageInSpellDocumentWithTag(
      $.NSMakeRange(0, word.length), $(word), $("en_US"), 0
    );
    return JSON.stringify({ words: ObjC.deepUnwrap(guesses) || [] });
  } catch (error) {
    return JSON.stringify({ error: String(error) });
  }
}
