@Service
public class JdyBusinessDataService {

    private static final Logger log = LoggerFactory.getLogger(JdyBusinessDataService.class);
    private static final DateTimeFormatter DISPLAY_TIME =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final DateTimeFormatter DISPLAY_DATE =
            DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");

    private final JdyFormMapper jdyFormMapper;
    private final JdyFormDataMapper jdyFormDataMapper;
    private final JdyPricingFormDataMapper jdyPricingFormDataMapper;
    private final JdyApiService jdyApiService;
    /** 过磅同步实时列表短缓存，避免翻页反复打简道云。 */
    private final Map<String, LiveListCache> weighingSyncCache = new ConcurrentHashMap<>();
    /** 业务收货全量缓存。简道云该表约三万条，拉全量较慢，缓存 15 分钟。 */
    private final Map<String, LiveListCache> receiptCache = new ConcurrentHashMap<>();
    /** 报废车入库全量缓存。简道云该表约三万条，拉全量较慢，缓存 15 分钟。 */
    private final Map<String, LiveListCache> scrappedVehicleCache = new ConcurrentHashMap<>();

    @Value("${jiandaoyun.image-dir:../admin-app/public/images}")
    private String imageDir;

    private static final class LiveListCache {
        final long expiresAt;
        final List<Map<String, Object>> rows;

        LiveListCache(long expiresAt, List<Map<String, Object>> rows) {
            this.expiresAt = expiresAt;
            this.rows = rows;
        }
    }

    public JdyBusinessDataService(JdyFormMapper jdyFormMapper,
                                  JdyFormDataMapper jdyFormDataMapper,
                                  JdyPricingFormDataMapper jdyPricingFormDataMapper,
                                  JdyApiService jdyApiService) {
        this.jdyFormMapper = jdyFormMapper;
        this.jdyFormDataMapper = jdyFormDataMapper;
        this.jdyPricingFormDataMapper = jdyPricingFormDataMapper;
        this.jdyApiService = jdyApiService;
    }