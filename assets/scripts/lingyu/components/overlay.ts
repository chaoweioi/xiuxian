/**
 * 弹层挂载：把全屏弹框/提示挂到页面节点的父级（Canvas）最上层
 *
 * 常驻 UI（BottomBar/TopHud/SideBar）由 PageManager.raisePersistentUi() 提到最后一级，
 * 页面节点里的弹框会被它们压住，所以弹框要挂到页面外面的 Canvas 上再置顶。
 * 挂出去之后就脱离了页面的 active 联动，页面切走时这里负责把它收掉。
 */
import { Node } from 'cc';

export function attachOverlay(page: Node, overlay: Node) {
    const layerRoot = page.parent || page;
    layerRoot.addChild(overlay);
    overlay.setSiblingIndex(layerRoot.children.length - 1);

    const onPageActive = () => {
        if (!page.isValid || !page.activeInHierarchy) {
            if (overlay.isValid) overlay.destroy();
        }
    };
    page.on(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, onPageActive);
    overlay.on(Node.EventType.NODE_DESTROYED, () => {
        if (page.isValid) page.off(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, onPageActive);
    });
}
