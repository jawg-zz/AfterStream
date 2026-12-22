import { useNavigate } from "react-router-dom";

import { ElementumSourceView } from "@/components/player/elementum/ElementumSourceView";
import { Menu } from "@/components/player/internals/ContextMenu";

export function ElementumPickerPart() {
  const navigate = useNavigate();

  return (
    <div className="h-full w-full flex items-center justify-center">
      <div className="w-full max-w-md h-[50vh] flex flex-col">
        <Menu.CardWithScrollable>
          <ElementumSourceView onBack={() => navigate(-1)} />
        </Menu.CardWithScrollable>
      </div>
    </div>
  );
}
