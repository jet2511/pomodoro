declare module 'lucide/dist/esm/replaceElement.mjs' {
    export default function replaceElement(
        element: Element,
        options: {
            nameAttr: string;
            icons: Record<string, unknown>;
            attrs: Record<string, string | number>;
        }
    ): Node | undefined;
}

declare module 'lucide/dist/esm/icons/*.mjs' {
    const iconNode: unknown;
    export default iconNode;
}
