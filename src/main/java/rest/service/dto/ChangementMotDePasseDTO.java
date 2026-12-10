package rest.service.dto;

/** Demande du 10/12 : changement du mot de passe provisoire a la premiere connexion (page de connexion). */
public class ChangementMotDePasseDTO {

    private String login;
    private String password;
    private String nouveau;

    public String getLogin() {
        return login;
    }

    public void setLogin(String login) {
        this.login = login;
    }

    public String getPassword() {
        return password;
    }

    public void setPassword(String password) {
        this.password = password;
    }

    public String getNouveau() {
        return nouveau;
    }

    public void setNouveau(String nouveau) {
        this.nouveau = nouveau;
    }
}
