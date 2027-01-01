import React from 'react';
import { Inbox } from 'lucide-react';

export function EmptyState({ icon: Icon = Inbox, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="w-10 h-10 rounded-md bg-[#F2F2EE] dark:bg-[#252525] border border-[#E5E5E0] dark:border-[#333333] flex items-center justify-center text-[#525252] dark:text-[#A1A1AA]">
        <Icon className="w-5 h-5" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-[#171717] dark:text-[#EAEAEA]">{title}</h3>
      {description && (
        <p className="mt-1 text-sm text-[#525252] dark:text-[#A1A1AA] max-w-sm">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
