/**
 * 把扁平数组组装为树。list 中节点的 id 必须唯一。
 */
export function buildTree(list, idKey = 'id', parentKey = 'parent_id') {
  const nodes = new Map();
  for (const item of list) {
    nodes.set(item[idKey], { ...item, children: [] });
  }
  const roots = [];
  for (const node of nodes.values()) {
    const parentId = node[parentKey];
    if (parentId && nodes.has(parentId)) {
      nodes.get(parentId).children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}
