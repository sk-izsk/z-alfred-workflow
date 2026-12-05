// Read-only access to the user's active Apple dictionaries; no compiled helper is needed.
function run(argv) {
  try {
    ObjC.import("Foundation");
    ObjC.import("DictionaryServices");
    var word = String(argv[0] || "");
    if (!word || word.length > 100) return JSON.stringify({ text: "" });
    var ref = $.DCSCopyTextDefinition(null, $(word), $.CFRangeMake(0, word.length));
    var text = ObjC.unwrap(ObjC.castRefToObject(ref));
    return JSON.stringify({ text: typeof text === "string" ? text : "" });
  } catch (error) {
    return JSON.stringify({ error: String(error) });
  }
}
