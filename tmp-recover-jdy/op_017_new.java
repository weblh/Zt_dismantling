        if ("pick-top-photo".equals(bizKey)) {
            return listPickTopPhotoFromDb(pageNo, pageSize, keyword);
        }
        if ("disassembly".equals(bizKey)) {
            return listDisassemblyFromDb(pageNo, pageSize, keyword);
        }
        if ("comprehensive-disassembly".equals(bizKey)) {
            return listComprehensiveDisassemblyFromDb(pageNo, pageSize, keyword);
        }
        if ("settlement".equals(bizKey)) {
            return listSettlementFromDb(pageNo, pageSize, keyword);
        }