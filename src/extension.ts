'use strict';

import * as vscode from 'vscode';
import Uglifier from './Uglifier';
import keywords from './keywords.json';
import dictionary from './dictionary.json';


export function activate(Context: vscode.ExtensionContext) {

    registerProviders(Context);
    registerCommands(Context);

}

// Document Symbol Provider
class PmlDocumentSymbolProvider implements vscode.DocumentSymbolProvider {
    public provideDocumentSymbols(document: vscode.TextDocument, token: vscode.CancellationToken): Thenable<vscode.SymbolInformation[]> {
        return new Promise((resolve, reject) => {
            const symbols: any[] = [];


            for (let i = 0; i < document.lineCount; i++) {
                const line = document.lineAt(i);

                const lineTrimmed: string = line.text.trim();

                if (lineTrimmed.toLowerCase().startsWith("define method .")) {
                    symbols.push({
                        name: line.text.substr(15),
                        kind: vscode.SymbolKind.Method,
                        location: new vscode.Location(document.uri, line.range)
                    });
                }

                if (lineTrimmed.toLowerCase().startsWith("define function ")) {
                    symbols.push({
                        name: line.text.substr(16),
                        kind: vscode.SymbolKind.Function,
                        location: new vscode.Location(document.uri, line.range)
                    });
                }
            }

            resolve(symbols);
        });
    }
}


function registerProviders(Context: vscode.ExtensionContext) {
    const subscriptions = Context.subscriptions;
    const langs = vscode.languages;


    subscriptions.push(langs.registerCompletionItemProvider("pml", new GeneralKeyboards()));
    subscriptions.push(langs.registerCompletionItemProvider("pml", new GeneralMethods()));
    subscriptions.push(langs.registerCompletionItemProvider("pml", new VariableMethods(), '!'));
    subscriptions.push(langs.registerDocumentSymbolProvider("pml", new PmlDocumentSymbolProvider()));

    subscriptions.push(langs.registerCompletionItemProvider("pml", new DocumentMethods(), '.'));

}


/** The range of a variable being typed (`!name` or `!!name`) that ends at the position, if any. */
function variableRange(document: vscode.TextDocument, position: vscode.Position): vscode.Range | undefined {
    const linePrefix = document.lineAt(position).text.substring(0, position.character);
    const match = /(?<![\w!.])!{1,2}\w*$/.exec(linePrefix);
    return match ? new vscode.Range(position.line, match.index, position.line, position.character) : undefined;
}


function registerCommands(Context: vscode.ExtensionContext) {
    const subscriptions = Context.subscriptions;

    subscriptions.push(Uglifier);
}

class DocumentMethods {

    provideCompletionItems(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken, context: vscode.CompletionContext) {

        // Methods of the current object or form are called as !this.method().
        const linePrefix = document.lineAt(position).text.substring(0, position.character);
        if (!/!this\.\w*$/i.test(linePrefix)) {
            return undefined;
        }

        const methods: Array<vscode.CompletionItem> = [];

        for (let i = 0; i < document.lineCount; i++) {
            const line = document.lineAt(i);

            const lineTrimmed: string = line.text.trim();

            if (lineTrimmed.toLowerCase().startsWith("define method .")) {
                const methodName = line.text.substr(15);
                methods.push(new vscode.CompletionItem(methodName, vscode.CompletionItemKind.Method));
            }

        }

        return methods;

    }
}


class GeneralKeyboards {
    provideCompletionItems(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken, context: vscode.CompletionContext) {

        // After ! only the variables of the file are offered.
        if (variableRange(document, position)) {
            return undefined;
        }

        // const activeEditor = vscode.window.activeTextEditor;

        return keywords.map(keyword => {

            // if (activeEditor) {
            //     let activeLine = activeEditor.selection.active.line;
            //     let activeLineText = document.lineAt(activeLine)
            // } else {
            //     let activeLineText = ''
            // }

            // if (activeLineText != '') {

            // }

            return new vscode.CompletionItem(keyword, vscode.CompletionItemKind.Keyword);
        });
    }
}


class GeneralMethods {
    provideCompletionItems(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken, context: vscode.CompletionContext) {

        if (variableRange(document, position)) {
            return undefined;
        }

        const filteredGeneralMethods = dictionary.filter(methods => methods.library === "General");
        const Methods = (filteredGeneralMethods[0].methods).map(method => {

            const item = new vscode.CompletionItem(method.label, vscode.CompletionItemKind.Method);

            if (method.snippet) {
                item.insertText = new vscode.SnippetString(method.snippet);
            }

            if (method.md) {
                item.documentation = new vscode.MarkdownString(method.md);
            }

            return item;

        });

        return Methods;
    }
}

class VariableMethods {

    // Parse the requested document each time, so the list follows edits and editor switches.
    // PML names are case-insensitive: offer each variable once, spelled as it was first written.
    // Globals are offered as !!name. An item replaces the ! or !! already typed, so accepting it never doubles them.
    provideCompletionItems(document: vscode.TextDocument, position: vscode.Position) {
        const names = new Map<string, string>();
        for (const variable of parseKeys(document) as { name: string, key: string, global: boolean }[]) {
            const key = (variable.global ? '!!' : '!') + variable.key;
            if (!names.has(key)) {
                names.set(key, (variable.global ? '!!' : '!') + variable.name);
            }
        }
        const range = variableRange(document, position);
        return [...names.values()].map(name => {
            const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Variable);
            if (range) {
                item.range = range;
            }
            return item;
        });
    }

    // provideCompletionItems(document: vscode.TextDocument, position: vscode.Position) {
    //     let list: any = [];
    //     let variables = this.variables;

    //     if (variables) {

    // var varNames = variables.forEach(function (v: any) {
    //     return (v.name);
    // });

    // let linePrefix = document.lineAt(position).text.substr(0, position.character);

    // variables.forEach(function (variable: any) {

    //     console.log(variable.name);

    // const filteredMethods = dictionary.filter(methods => methods.library === variable.type);

    // let item = new vscode.CompletionItem("!" + variable.name, vscode.CompletionItemKind.Variable);

    // let Methods = (filteredMethods[0].methods).map(method => {

    //     let item = new vscode.CompletionItem("!" + variable.name, vscode.CompletionItemKind.Method);

    //     // if (method.snippet) {
    //     //     item.insertText = new vscode.SnippetString(method.snippet);
    //     // }

    //     // if (method.md) {
    //     //     item.documentation = new vscode.MarkdownString(method.md);
    //     // }

    //     return item;

    // });

    //             list.push(item);

    //         });
    //     }
    //     console.log(list);

    //     return list;

    // }


}


function parseKeys(document: vscode.TextDocument) {
    const lines = document.lineCount;

    let varString: { name: string, key: string, type: string, from: number, to: number | null, global: boolean };
    const variables: any[] = [];

    for (let l = 0; l < lines; l++) {
        let lineContent = document.lineAt(l).text;

        //replace consecutive spaces with one space
        lineContent = lineContent.replace(/[ ]{2,}/g, '');

        // Disregards commented lines
        if (!lineContent.startsWith('--')) {
            const regex = /(?:^|[^!])!+(\w+)/g;
            let match;
            let type = "";
            let from = 0;
            let global;

            if (lineContent.toLowerCase().startsWith('define ') || lineContent.toLowerCase().startsWith('endmethod')) {

                variables.forEach(function (variable) {

                    //set "unclosed" variables valid until here
                    if (variable.to === null) {
                        variable.to = l;
                    }

                });

            }

            while ((match = regex.exec(lineContent)) !== null) {
                if (match && match[1].toLowerCase() !== "this") {

                    let to = null;
                    from = l;

                    //set the global variable valid up to the end of the file
                    if (match[0].includes('!!')) {
                        global = true;
                        to = lines;
                    } else {
                        global = false;
                    }


                    if (lineContent.toLowerCase().startsWith('setup form')) {
                        type = "Form";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marui(')) {
                        type = "MarUi";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marutil(')) {
                        type = "MarUtil";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object mardrafting(')) {
                        type = "MarDrafting";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marcaptureregionplanar(')) {
                        type = "MarCaptureRegionPlanar";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marcontourplanar(')) {
                        type = "MarContourPlanar";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marrectangleplanar(')) {
                        type = "MarRectanglePlanar";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marelementhandle(')) {
                        type = "MarElementHandle";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marmodel(')) {
                        type = "MarModel";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object mardex(')) {
                        type = "MarDex";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marpanelschema(')) {
                        type = "MarPanelSchema";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marpoint(')) {
                        type = "MarPoint";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marpointplanar(')) {
                        type = "MarPointPlanar";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marsymbolicview(')) {
                        type = "MarSymbolicView";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marhullpan(')) {
                        type = "MarHullPan";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marhullpan(')) {
                        type = "MarHullPan";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marprintoptions(')) {
                        type = "MarPrintOptions";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object netdatasource(')) {
                        type = "NetDataSource";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marpythonengine(')) {
                        type = "MarPythonEngine";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object pmlfilebrowser(')) {
                        type = "PMLFileBrowser";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object file(')) {
                        type = "file";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object format(')) {
                        type = "format";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object datetime(')) {
                        type = "DateTime";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object martext(')) {
                        type = "MarText";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marsymbol(')) {
                        type = "MarSymbol";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object marcolour(')) {
                        type = "MarColour";
                    }

                    // add here something like var !x COLL
                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object collection(')
                        || lineContent.toLowerCase().includes('var !' + match[1].toLowerCase() + ' coll')
                    ) {
                        type = "Collection";
                    }

                    const ArrayRegex = new RegExp("!" + match[1] + "\\[\\d+\\]", 'g');

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' is array')
                        || lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = array(')
                        || lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object array(')
                        || ArrayRegex.exec(lineContent)
                    ) {
                        type = "array";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' is boolean')
                        || lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object boolean(')
                        || lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = true')
                        || lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = false')
                    ) {
                        type = "boolean";
                    }

                    //add here something like var !x USER|HOST|CLOCK ...
                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' is string')
                        || lineContent.includes(match[1] + " = '")
                        || lineContent.includes(match[1] + " = |")
                    ) {
                        type = "string";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' is gadget')) {
                        type = "gadget";
                    }

                    const RealRegex = new RegExp("!" + match[1] + "\\s+=\\s+\\d+", 'g');

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' is real')
                        || RealRegex.exec(lineContent)
                    ) {
                        type = "real";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' is any')) {
                        type = "any";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = current project')) {
                        type = "project";
                    }

                    if (lineContent.toLowerCase().includes('!' + match[1].toLowerCase() + ' = object dbref(')) {
                        type = "DBRef";
                    }


                    varString = {
                        name: match[1],
                        key: match[1].toLowerCase(),
                        type: type,
                        from: from,
                        to: to,
                        global: global
                    };

                    const filterTo = variables.filter(variable => (variable.key === varString.key && variable.to === varString.to));

                    if (filterTo.length === 0) {
                        variables.push(varString);
                    }


                    if (type !== null) {
                        variables.forEach(function (variable) {

                            if (variable.key === varString.key && variable.type === null) {
                                variable.type = type;
                            }

                        });
                    }

                }

            }

        }

    }

    const Recognized = variables.filter(variable => (variable.type !== null));

    return Recognized;
}


