package rest;

import java.lang.annotation.Annotation;
import java.net.URI;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import javax.ws.rs.core.CacheControl;
import javax.ws.rs.core.EntityTag;
import javax.ws.rs.core.GenericType;
import javax.ws.rs.core.Link;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.MultivaluedMap;
import javax.ws.rs.core.NewCookie;
import javax.ws.rs.core.Response;
import javax.ws.rs.core.UriBuilder;
import javax.ws.rs.core.Variant;
import javax.ws.rs.ext.RuntimeDelegate;

/**
 * Reponses JAX-RS minimales pour appeler une ressource REST hors du serveur (les tests n'ont pas Jersey) : seuls le
 * statut et le corps sont gardes. A poser par {@link #installer()} avant d'appeler une methode qui rend une
 * {@link Response}.
 */
final class ReponsesSansServeur extends RuntimeDelegate {

    static void installer() {
        RuntimeDelegate.setInstance(new ReponsesSansServeur());
    }

    @Override
    public UriBuilder createUriBuilder() {
        throw new UnsupportedOperationException();
    }

    @Override
    public Response.ResponseBuilder createResponseBuilder() {
        return new Constructeur();
    }

    @Override
    public Variant.VariantListBuilder createVariantListBuilder() {
        throw new UnsupportedOperationException();
    }

    @Override
    public <T> T createEndpoint(javax.ws.rs.core.Application application, Class<T> endpointType) {
        throw new UnsupportedOperationException();
    }

    @Override
    public <T> HeaderDelegate<T> createHeaderDelegate(Class<T> type) {
        throw new UnsupportedOperationException();
    }

    @Override
    public Link.Builder createLinkBuilder() {
        throw new UnsupportedOperationException();
    }

    static final class Reponse extends Response {
        final int statut;
        final Object corps;

        Reponse(int statut, Object corps) {
            this.statut = statut;
            this.corps = corps;
        }

        @Override
        public int getStatus() {
            return statut;
        }

        @Override
        public StatusType getStatusInfo() {
            return Status.fromStatusCode(statut);
        }

        @Override
        public Object getEntity() {
            return corps;
        }

        @Override
        public <T> T readEntity(Class<T> entityType) {
            return entityType.cast(corps);
        }

        @Override
        public <T> T readEntity(GenericType<T> entityType) {
            throw new UnsupportedOperationException();
        }

        @Override
        public <T> T readEntity(Class<T> entityType, Annotation[] annotations) {
            return entityType.cast(corps);
        }

        @Override
        public <T> T readEntity(GenericType<T> entityType, Annotation[] annotations) {
            throw new UnsupportedOperationException();
        }

        @Override
        public boolean hasEntity() {
            return corps != null;
        }

        @Override
        public boolean bufferEntity() {
            return false;
        }

        @Override
        public void close() {
            // rien
        }

        @Override
        public MediaType getMediaType() {
            return null;
        }

        @Override
        public Locale getLanguage() {
            return null;
        }

        @Override
        public int getLength() {
            return -1;
        }

        @Override
        public Set<String> getAllowedMethods() {
            return Collections.emptySet();
        }

        @Override
        public Map<String, NewCookie> getCookies() {
            return Collections.emptyMap();
        }

        @Override
        public EntityTag getEntityTag() {
            return null;
        }

        @Override
        public Date getDate() {
            return null;
        }

        @Override
        public Date getLastModified() {
            return null;
        }

        @Override
        public URI getLocation() {
            return null;
        }

        @Override
        public Set<Link> getLinks() {
            return Collections.emptySet();
        }

        @Override
        public boolean hasLink(String relation) {
            return false;
        }

        @Override
        public Link getLink(String relation) {
            return null;
        }

        @Override
        public Link.Builder getLinkBuilder(String relation) {
            return null;
        }

        @Override
        public MultivaluedMap<String, Object> getMetadata() {
            return new javax.ws.rs.core.MultivaluedHashMap<>();
        }

        @Override
        public MultivaluedMap<String, String> getStringHeaders() {
            return new javax.ws.rs.core.MultivaluedHashMap<>();
        }

        @Override
        public String getHeaderString(String name) {
            return null;
        }
    }

    static final class Constructeur extends Response.ResponseBuilder {
        private int statut = 200;
        private Object corps;

        @Override
        public Response build() {
            return new Reponse(statut, corps);
        }

        @Override
        public Response.ResponseBuilder clone() {
            Constructeur c = new Constructeur();
            c.statut = statut;
            c.corps = corps;
            return c;
        }

        @Override
        public Response.ResponseBuilder status(int status) {
            statut = status;
            return this;
        }

        @Override
        public Response.ResponseBuilder status(int status, String reasonPhrase) {
            statut = status;
            return this;
        }

        @Override
        public Response.ResponseBuilder entity(Object entity) {
            corps = entity;
            return this;
        }

        @Override
        public Response.ResponseBuilder entity(Object entity, Annotation[] annotations) {
            corps = entity;
            return this;
        }

        @Override
        public Response.ResponseBuilder allow(String... methods) {
            return this;
        }

        @Override
        public Response.ResponseBuilder allow(Set<String> methods) {
            return this;
        }

        @Override
        public Response.ResponseBuilder cacheControl(CacheControl cacheControl) {
            return this;
        }

        @Override
        public Response.ResponseBuilder encoding(String encoding) {
            return this;
        }

        @Override
        public Response.ResponseBuilder header(String name, Object value) {
            return this;
        }

        @Override
        public Response.ResponseBuilder replaceAll(MultivaluedMap<String, Object> headers) {
            return this;
        }

        @Override
        public Response.ResponseBuilder language(String language) {
            return this;
        }

        @Override
        public Response.ResponseBuilder language(Locale language) {
            return this;
        }

        @Override
        public Response.ResponseBuilder type(MediaType type) {
            return this;
        }

        @Override
        public Response.ResponseBuilder type(String type) {
            return this;
        }

        @Override
        public Response.ResponseBuilder variant(Variant variant) {
            return this;
        }

        @Override
        public Response.ResponseBuilder contentLocation(URI location) {
            return this;
        }

        @Override
        public Response.ResponseBuilder cookie(NewCookie... cookies) {
            return this;
        }

        @Override
        public Response.ResponseBuilder expires(Date expires) {
            return this;
        }

        @Override
        public Response.ResponseBuilder lastModified(Date lastModified) {
            return this;
        }

        @Override
        public Response.ResponseBuilder location(URI location) {
            return this;
        }

        @Override
        public Response.ResponseBuilder tag(EntityTag tag) {
            return this;
        }

        @Override
        public Response.ResponseBuilder tag(String tag) {
            return this;
        }

        @Override
        public Response.ResponseBuilder variants(Variant... variants) {
            return this;
        }

        @Override
        public Response.ResponseBuilder variants(List<Variant> variants) {
            return this;
        }

        @Override
        public Response.ResponseBuilder links(Link... links) {
            return this;
        }

        @Override
        public Response.ResponseBuilder link(URI uri, String rel) {
            return this;
        }

        @Override
        public Response.ResponseBuilder link(String uri, String rel) {
            return this;
        }
    }
}
