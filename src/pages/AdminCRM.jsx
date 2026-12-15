import React from 'react';
import CustomerDirectory from '../components/admin/CustomerDirectory';

export default function AdminCRM() {
  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 space-y-5">
      <CustomerDirectory isStandalonePage />
    </div>
  );
}
