package com.zuantan.dismantling.websocket;

import java.security.Principal;

public class CsPrincipal implements Principal {

    private final String name;
    private final String type;
    private final Long id;

    public CsPrincipal(String type, Long id) {
        this.type = type;
        this.id = id;
        this.name = type + ":" + id;
    }

    @Override
    public String getName() {
        return name;
    }

    public String getType() {
        return type;
    }

    public Long getId() {
        return id;
    }

    public boolean isVisitor() {
        return "VISITOR".equals(type);
    }

    public boolean isAgent() {
        return "AGENT".equals(type);
    }
}
