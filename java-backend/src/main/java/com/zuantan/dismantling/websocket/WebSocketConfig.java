package com.zuantan.dismantling.websocket;

import com.zuantan.dismantling.util.JwtUtil;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

/** 客服聊天 WebSocket：仅收车实例启用，议价 Profile 不加载 */
@Configuration
@Profile("!bargain")
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    private final JwtUtil jwtUtil;

    public WebSocketConfig(JwtUtil jwtUtil) {
        this.jwtUtil = jwtUtil;
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        registry.addEndpoint("/ws/customer-service")
                .setAllowedOriginPatterns("*")
                .withSockJS();
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.enableSimpleBroker("/topic", "/queue");
        registry.setApplicationDestinationPrefixes("/app");
        registry.setUserDestinationPrefix("/user");
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(new ChannelInterceptor() {
            @Override
            public Message<?> preSend(Message<?> message, MessageChannel channel) {
                StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
                if (accessor == null) {
                    return message;
                }
                if (StompCommand.CONNECT.equals(accessor.getCommand())) {
                    String auth = firstNativeHeader(accessor, "Authorization");
                    if (auth == null) {
                        auth = firstNativeHeader(accessor, "authorization");
                    }
                    if (auth == null || !auth.startsWith("Bearer ")) {
                        throw new IllegalArgumentException("WebSocket未认证");
                    }
                    String token = auth.substring(7);
                    if (!jwtUtil.validateToken(token)) {
                        throw new IllegalArgumentException("WebSocket token无效");
                    }
                    if (jwtUtil.isVisitorToken(token)) {
                        Long visitorId = jwtUtil.getVisitorIdFromToken(token);
                        accessor.setUser(new CsPrincipal("VISITOR", visitorId));
                    } else {
                        Long userId = jwtUtil.getUserIdFromToken(token);
                        accessor.setUser(new CsPrincipal("AGENT", userId));
                    }
                }
                return message;
            }
        });
    }

    private static String firstNativeHeader(StompHeaderAccessor accessor, String name) {
        java.util.List<String> values = accessor.getNativeHeader(name);
        if (values == null || values.isEmpty()) {
            return null;
        }
        return values.get(0);
    }
}
