'use strict';

import * as vscode from 'vscode';
import Uglifier from './Uglifier';
import keywords from './keywords.json';
import dictionary from './dictionary.json';
import { TextContext, textContextAt } from './textContext';
import { DocumentWords } from './documentWords';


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


    subscriptions.push(langs.registerCompletionItemProvider("pml", onlyIn(['code'], new GeneralKeyboards())));
    subscriptions.push(langs.registerCompletionItemProvider("pml", onlyIn(['code'], new GeneralMethods())));
    subscriptions.push(langs.registerCompletionItemProvider("pml", onlyIn(['code'], new VariableMethods())));
    subscriptions.push(langs.registerCompletionItemProvider("pml", onlyIn(['code'], new DocumentWords())));
    subscriptions.push(langs.registerDocumentSymbolProvider("pml", new PmlDocumentSymbolProvider()));

    // Strings too: callback strings such as |!this.apply()| hold PML code.
    subscriptions.push(langs.registerCompletionItemProvider("pml", onlyIn(['code', 'string'], new DocumentMethods()), '.'));

}


/** Runs the provider only when the cursor is in one of the allowed contexts (never in comments, for example). */
function onlyIn(allowed: TextContext[], provider: vscode.CompletionItemProvider): vscode.CompletionItemProvider {
    return {
        provideCompletionItems(document, position, token, context) {
            if (!allowed.includes(textContextAt(document, position))) {
                return undefined;
            }
            return provider.provideCompletionItems(document, position, token, context);
        }
    };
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
    provideCompletionItems(document: vscode.TextDocument) {
        return parseKeys(document).map((variable: { name: string; }) => {
            return new vscode.CompletionItem("!" + variable.name, vscode.CompletionItemKind.Variable);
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

    let varString: { name: string, type: string, from: number, to: number | null, global: boolean };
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
                if (match && match[1] !== "this") {

                    let to = null;
                    from = l;

                    //set the global variable valid up to the end of the file
                    if (lineContent.includes('!!' + match[1])) {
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
                        name: match[1].toLowerCase(),
                        type: type,
                        from: from,
                        to: to,
                        global: global
                    };

                    const filterTo = variables.filter(variable => (variable.name === varString.name && variable.to === varString.to));

                    if (filterTo.length === 0) {
                        variables.push(varString);
                    }


                    if (type !== null) {
                        variables.forEach(function (variable) {

                            if (variable.name === varString.name && variable.type === null) {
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


