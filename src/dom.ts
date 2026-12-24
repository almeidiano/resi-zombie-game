/** An element of index.html by its id. Name the type when it is more than a plain element. */
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
