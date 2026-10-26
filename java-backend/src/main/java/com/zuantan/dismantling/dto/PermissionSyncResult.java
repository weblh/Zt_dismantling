package com.zuantan.dismantling.dto;

public class PermissionSyncResult {

    private OrgSyncResult orgSync;
    private int jdyFormsSeen;
    private int menusMatched;
    private int menusSkippedNoLocal;
    private int jdyRolesSeen;
    private int usersAssigned;
    private int usersSkipped;
    private String message;

    public OrgSyncResult getOrgSync() {
        return orgSync;
    }

    public void setOrgSync(OrgSyncResult orgSync) {
        this.orgSync = orgSync;
    }

    public int getJdyFormsSeen() {
        return jdyFormsSeen;
    }

    public void setJdyFormsSeen(int jdyFormsSeen) {
        this.jdyFormsSeen = jdyFormsSeen;
    }

    public int getMenusMatched() {
        return menusMatched;
    }

    public void setMenusMatched(int menusMatched) {
        this.menusMatched = menusMatched;
    }

    public int getMenusSkippedNoLocal() {
        return menusSkippedNoLocal;
    }

    public void setMenusSkippedNoLocal(int menusSkippedNoLocal) {
        this.menusSkippedNoLocal = menusSkippedNoLocal;
    }

    public int getJdyRolesSeen() {
        return jdyRolesSeen;
    }

    public void setJdyRolesSeen(int jdyRolesSeen) {
        this.jdyRolesSeen = jdyRolesSeen;
    }

    public int getUsersAssigned() {
        return usersAssigned;
    }

    public void setUsersAssigned(int usersAssigned) {
        this.usersAssigned = usersAssigned;
    }

    public int getUsersSkipped() {
        return usersSkipped;
    }

    public void setUsersSkipped(int usersSkipped) {
        this.usersSkipped = usersSkipped;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }
}
