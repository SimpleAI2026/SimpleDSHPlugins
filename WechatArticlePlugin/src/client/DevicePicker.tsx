import { Icon } from '../../../libs/ui/icons.tsx';
import { Popover } from '../../../libs/ui/popover.tsx';
import { devicesByGroup, formatDeviceSize, type PreviewDevice, type PreviewDeviceGroupId } from '../shared/devices.ts';
import { PluginIcon, type PluginIconName } from './icons.tsx';

const GROUP_ICONS: Record<PreviewDeviceGroupId, PluginIconName> = {
  responsive: 'responsive',
  mobile: 'phone',
  foldable: 'foldable',
  'tablet-desktop': 'tablet',
  'smart-display': 'display',
  pc: 'desktop',
};

export function DevicePicker({ device, onSelect }: { device: PreviewDevice; onSelect: (id: string) => void }) {
  const size = formatDeviceSize(device);
  return (
    <Popover
      label="选择预览设备"
      role="listbox"
      align="end"
      triggerClassName="wx-device-trigger"
      trigger={
        <>
          <PluginIcon name={GROUP_ICONS[device.group]} size={14} />
          <span className="wx-device-trigger-name">{device.label}</span>
          {size && <span className="wx-device-trigger-size">{size}</span>}
          <Icon name="chevron-down" size={12} />
        </>
      }
    >
      {(close) => (
        <div className="wx-device-menu">
          {devicesByGroup().map(({ group, devices }) => (
            <div key={group.id} className="wx-device-group" role="group" aria-label={group.label}>
              <div className="wx-device-group-label" aria-hidden="true">{group.label}</div>
              {devices.map((d) => {
                const selected = d.id === device.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className="wx-device-option"
                    data-device-id={d.id}
                    onClick={() => {
                      onSelect(d.id);
                      close();
                    }}
                  >
                    <span className="wx-device-check">{selected && <Icon name="check" size={14} />}</span>
                    <span className="wx-device-option-name">{d.label}</span>
                    <span className="wx-device-option-size">{formatDeviceSize(d)}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </Popover>
  );
}
