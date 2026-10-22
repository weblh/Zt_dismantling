        if ("scrapped-vehicle".equals(bizKey)) {
            return listScrappedVehicleFromDb(pageNo, pageSize, keyword);
        }
        if ("settlement".equals(bizKey)) {
            return listSettlementFromDb(pageNo, pageSize, keyword);
        }
        // 简道云镜像表已下线
        return new PageResult<>(0L, new ArrayList<>());
    }