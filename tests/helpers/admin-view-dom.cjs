/* Minimal DOM surface for the existing VM lifecycle tests, not a browser substitute.
   Native rendering/focus/actions are separately verified by P7-B server/browser tests. */
function adminViewDom(getNode) {
  const wrap = node => Object.assign(node, {
    querySelector: () => null,
    querySelectorAll: () => [],
    setAttribute() {},
    replaceChildren() { this.innerHTML = ''; },
    append(...children) { (this.children ||= []).push(...children); },
    focus() {}
  });
  return {
    documentElement: { lang: 'en' },
    getElementById: id => wrap(getNode(id)),
    createElement: tag => wrap({ tagName: tag.toUpperCase(), dataset: {} }),
    querySelector: selector => selector === '.admin-active-header' ? wrap(getNode('header')) : null,
    querySelectorAll: () => []
  };
}
module.exports = { adminViewDom };
