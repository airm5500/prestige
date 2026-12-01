package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.util.Collections;
import java.util.List;
import java.util.Random;

import javax.persistence.EntityManager;
import javax.persistence.PersistenceException;
import javax.persistence.TypedQuery;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import dal.TUser;
import rest.service.dto.AccountInfoDTO;

/**
 * J30-5 (journaux de la capitale du 30/11, 8 erreurs) : NullPointerException dans {@code getAccount}.
 *
 * Quand la base est injoignable (« Host blocked », pool plein), la lecture du profil de l'utilisateur echouait,
 * {@code getTRoleUser} avalait l'erreur et rendait null, et {@code getAccount} levait une NullPointerException : la
 * requete user/account rendait 500 et l'ecran affichait le texte brut de l'erreur.
 *
 * Regles :
 * <ul>
 * <li>base injoignable : getAccount ne leve rien et rend null (la ressource repond alors 503, « reessayer ») ;</li>
 * <li>utilisateur sans profil actif : compte rendu, profil vide, ecran d'accueil par defaut (mainmenumanager) ;</li>
 * <li>compte systeme (00) : inchange, tableau de bord, sans lecture en base.</li>
 * </ul>
 * Cas varies : 2 000 utilisateurs tires au hasard (graine fixe), une fois sur deux base injoignable, sinon sans profil.
 */
class CompteBaseInjoignableTest {

    /** Gestionnaire d'entites dont toute requete echoue comme un pool sans connexion, ou ne trouve rien. */
    private static EntityManager em(boolean injoignable) {
        TypedQuery<?> requete = (TypedQuery<?>) Proxy.newProxyInstance(TypedQuery.class.getClassLoader(),
                new Class<?>[] { TypedQuery.class }, (proxy, m, args) -> {
                    String n = m.getName();
                    if ("getSingleResult".equals(n) || "getResultList".equals(n)) {
                        if (injoignable) {
                            throw new PersistenceException("Unable to acquire JDBC Connection");
                        }
                        if ("getSingleResult".equals(n)) {
                            throw new javax.persistence.NoResultException();
                        }
                        return Collections.emptyList();
                    }
                    return proxy;
                });
        return (EntityManager) Proxy.newProxyInstance(EntityManager.class.getClassLoader(),
                new Class<?>[] { EntityManager.class }, (proxy, m, args) -> {
                    if (m.getName().startsWith("create")) {
                        return requete;
                    }
                    throw new UnsupportedOperationException(m.getName());
                });
    }

    private static UserServiceImpl service(boolean injoignable) throws Exception {
        UserServiceImpl s = new UserServiceImpl();
        Field f = UserServiceImpl.class.getDeclaredField("em");
        f.setAccessible(true);
        f.set(s, em(injoignable));
        return s;
    }

    private static TUser utilisateur(String id) {
        TUser u = new TUser();
        u.setLgUSERID(id);
        u.setStrLOGIN("essai" + id);
        u.setStrFIRSTNAME("Prenom");
        u.setStrLASTNAME("Nom");
        u.setStrSTATUT("enable");
        return u;
    }

    @Test
    @DisplayName("Base injoignable : pas de NullPointerException, getAccount rend null")
    void baseInjoignable() throws Exception {
        UserServiceImpl s = service(true);
        AccountInfoDTO[] r = new AccountInfoDTO[1];
        assertDoesNotThrow(() -> r[0] = s.getAccount(utilisateur("U1")));
        assertNull(r[0]);
    }

    @Test
    @DisplayName("Utilisateur sans profil actif : compte rendu, profil vide, accueil par defaut")
    void sansProfil() throws Exception {
        UserServiceImpl s = service(false);
        AccountInfoDTO[] r = new AccountInfoDTO[1];
        assertDoesNotThrow(() -> r[0] = s.getAccount(utilisateur("U2")));
        assertNotNull(r[0]);
        assertEquals("", r[0].getRole());
        assertEquals("mainmenumanager", r[0].getXtypeload());
        assertEquals("U2", r[0].getLgUSERID());
    }

    @Test
    @DisplayName("Compte systeme : inchange, tableau de bord, meme base injoignable")
    void compteSysteme() throws Exception {
        AccountInfoDTO r = service(true).getAccount(utilisateur("00"));
        assertNotNull(r);
        assertEquals("SYSTEM_USER", r.getRole());
        assertEquals("dashboard", r.getXtypeload());
    }

    @Test
    @DisplayName("2 000 cas au hasard (graine fixe) : jamais d'exception ; null si et seulement si base injoignable")
    void casAuHasard() throws Exception {
        Random alea = new Random(30_05L);
        UserServiceImpl injoignable = service(true);
        UserServiceImpl sansProfil = service(false);
        int nuls = 0;
        int rendus = 0;
        for (int i = 0; i < 2000; i++) {
            boolean panne = alea.nextBoolean();
            String id = alea.nextInt(10) == 0 ? "00" : "U" + alea.nextInt(1_000_000);
            TUser u = utilisateur(id);
            AccountInfoDTO r = (panne ? injoignable : sansProfil).getAccount(u);
            boolean attenduNul = panne && !"00".equals(id);
            assertEquals(attenduNul, r == null, "cas " + i + " id=" + id + " panne=" + panne);
            if (r == null) {
                nuls++;
            } else {
                rendus++;
                assertEquals(id, r.getLgUSERID());
                assertEquals("00".equals(id) ? "dashboard" : "mainmenumanager", r.getXtypeload());
            }
        }
        assertEquals(2000, nuls + rendus);
        List<Integer> parts = List.of(nuls, rendus);
        parts.forEach(n -> org.junit.jupiter.api.Assertions.assertTrue(n > 500, "cas varies : " + parts));
    }
}
